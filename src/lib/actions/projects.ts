'use server';

import { revalidatePath } from 'next/cache';
import { requireRole } from '@/lib/auth/authorize';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { toDbProjectCategory, toDbProjectStatus } from '@/lib/supabase/projectMapper';
import { generateReferenceCode, validateProjectForm, type ProjectFormValues, type ProjectWrite } from '@/lib/projects/form';
import { isProjectRegion } from '@/lib/projects/regions';
import { isAdminRole } from '@/lib/auth/roles';
import type { LifecycleStageId, ProjectCategory, ProjectStatus } from '@/types/project';
import { type ActionResult, UUID_PATTERN, cleanText, toActionError } from './shared';

/**
 * Server Actions are public HTTP endpoints: every argument is untrusted and
 * validated here, and every action checks the caller's role before touching
 * the database. RLS and guard triggers enforce the same rules again.
 */

const LIFECYCLE_STAGES: readonly LifecycleStageId[] = [
  'planning',
  'procurement',
  'implementation',
  'completion',
];

export interface ChangeProjectStatusInput {
  projectId: string;
  status: ProjectStatus;
  lifecycleStage?: LifecycleStageId;
  note?: string;
}

/**
 * Changes a project's status (and optionally lifecycle stage). The database
 * records the change in project_status_history with the note. Engineers can
 * only change projects they are assigned to; that check happens in RLS.
 */
export async function changeProjectStatus(
  input: ChangeProjectStatusInput
): Promise<ActionResult> {
  try {
    await requireRole('super_admin', 'lgu_admin', 'planning_officer', 'bac_member', 'project_engineer');

    const dbStatus = toDbProjectStatus(input?.status);
    if (typeof input?.projectId !== 'string' || !UUID_PATTERN.test(input.projectId)) {
      return { ok: false, error: 'Invalid project id.' };
    }
    if (!dbStatus) {
      return { ok: false, error: 'Invalid project status.' };
    }
    if (input.lifecycleStage !== undefined && !LIFECYCLE_STAGES.includes(input.lifecycleStage)) {
      return { ok: false, error: 'Invalid lifecycle stage.' };
    }
    const note = input.note === undefined || input.note === '' ? null : cleanText(input.note, 2000);
    if (input.note && note === null) {
      return { ok: false, error: 'Note must be 2,000 characters or fewer.' };
    }

    const supabase = await createSupabaseServerClient();
    const { error } = await supabase!.rpc('change_project_status', {
      p_project_id: input.projectId,
      p_status: dbStatus,
      p_stage: input.lifecycleStage ?? null,
      p_note: note,
    });
    if (error) {
      return toActionError(error);
    }

    revalidatePath('/dashboard', 'layout');
    return { ok: true, data: undefined };
  } catch (error) {
    return toActionError(error);
  }
}

export interface SubmitConcernInput {
  title: string;
  body: string;
  projectId?: string;
  barangay?: string;
}

/**
 * Lets any signed-in user submit a citizen concern. It stays private to the
 * submitter and LGU staff until staff publish it (enforced in the database).
 */
export async function submitConcern(
  input: SubmitConcernInput
): Promise<ActionResult<{ id: string }>> {
  try {
    await requireRole();

    const title = cleanText(input?.title, 300);
    const body = cleanText(input?.body, 10000);
    if (!title || title.length < 3) {
      return { ok: false, error: 'Please enter a title of 3 to 300 characters.' };
    }
    if (!body) {
      return { ok: false, error: 'Please describe the concern (up to 10,000 characters).' };
    }
    if (input.projectId !== undefined && (typeof input.projectId !== 'string' || !UUID_PATTERN.test(input.projectId))) {
      return { ok: false, error: 'Invalid project id.' };
    }
    const barangay = input.barangay === undefined ? null : cleanText(input.barangay, 200);

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase!
      .from('reports')
      .insert({
        report_type: 'citizen_concern',
        title,
        body,
        project_id: input.projectId ?? null,
        barangay,
      })
      .select('id')
      .single();
    if (error) {
      return toActionError(error);
    }

    return { ok: true, data: { id: data.id as string } };
  } catch (error) {
    return toActionError(error);
  }
}

// -----------------------------------------------------------------------------
// Adding and editing a project by hand
// -----------------------------------------------------------------------------

const EDIT_ROLES = ['super_admin', 'lgu_admin', 'planning_officer'] as const;

function toProjectColumns(data: ProjectWrite) {
  return {
    ...data,
    category: toDbProjectCategory(data.category as ProjectCategory),
    status: toDbProjectStatus(data.status),
  };
}

/**
 * Adds a project. Only a title and a category are required; the rest is filled
 * in later. A reference code is generated when none is given. New projects start
 * as drafts unless the form says published, and the person who adds one owns it.
 */
export async function createProject(
  input: ProjectFormValues,
  region?: string,
): Promise<ActionResult<{ id: string; referenceCode: string }>> {
  try {
    const actor = await requireRole(...EDIT_ROLES);
    // A Government Employee's project takes their own region (the database stamps it).
    // Administrators may pick one; the account has to have one to add projects.
    if (!isAdminRole(actor.role) && !actor.region) {
      return { ok: false, error: 'Your account has no region yet. Ask an administrator to assign one before adding projects.' };
    }
    if (region && !isProjectRegion(region)) return { ok: false, error: 'Choose a region from the list.' };
    const parsed = validateProjectForm(input);
    if (!parsed.ok) return { ok: false, error: Object.values(parsed.errors)[0] ?? 'Check the form and try again.' };

    const supabase = await createSupabaseServerClient();
    if (!supabase) return { ok: false, error: 'The database is not connected right now.' };

    const custom = parsed.data.reference_code;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const referenceCode = custom ?? generateReferenceCode();
      const { data, error } = await supabase
        .from('projects')
        .insert({ ...toProjectColumns(parsed.data), reference_code: referenceCode, ...(isAdminRole(actor.role) && region ? { region } : {}) })
        .select('id, reference_code')
        .single();
      if (!error && data) {
        revalidatePath('/dashboard', 'layout');
        return { ok: true, data: { id: data.id as string, referenceCode: data.reference_code as string } };
      }
      if (error?.code === '23505') {
        if (custom) return { ok: false, error: `The reference code ${custom} is already used by another project.` };
        continue; // a generated code clashed: draw another
      }
      return toActionError(error);
    }
    return { ok: false, error: 'Could not generate a free reference code. Please try again.' };
  } catch (error) {
    return toActionError(error);
  }
}

/** Saves the changes to a project the person is allowed to edit (the database decides which). */
export async function updateProject(projectId: string, input: ProjectFormValues, region?: string | null): Promise<ActionResult> {
  try {
    const actor = await requireRole(...EDIT_ROLES);
    if (region && !isProjectRegion(region)) return { ok: false, error: 'Choose a region from the list.' };
    if (typeof projectId !== 'string' || !UUID_PATTERN.test(projectId)) return { ok: false, error: 'Invalid project id.' };
    const parsed = validateProjectForm(input);
    if (!parsed.ok) return { ok: false, error: Object.values(parsed.errors)[0] ?? 'Check the form and try again.' };

    const supabase = await createSupabaseServerClient();
    if (!supabase) return { ok: false, error: 'The database is not connected right now.' };

    const columns = toProjectColumns(parsed.data);
    // Leaving the code empty while editing keeps the one it has.
    const { reference_code: code, ...rest } = columns;
    const { data, error } = await supabase
      .from('projects')
      .update({ ...(code ? { ...rest, reference_code: code } : rest), ...(isAdminRole(actor.role) && region !== undefined ? { region: region || null } : {}) })
      .eq('id', projectId)
      .select('id');
    if (error) {
      if (error.code === '23505') return { ok: false, error: 'That reference code is already used by another project.' };
      return toActionError(error);
    }
    if (!data || data.length === 0) {
      return { ok: false, error: 'You can only edit projects in your own region (or ones you are assigned to).' };
    }
    revalidatePath('/dashboard', 'layout');
    return { ok: true, data: undefined };
  } catch (error) {
    return toActionError(error);
  }
}
