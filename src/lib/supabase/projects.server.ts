import 'server-only';
import { cache } from 'react';
import { SAMPLE_LGU_PROJECTS } from '@/data/sampleProjects';
import { createSupabaseServerClient } from './server';
import { mapProjectRow, PROJECT_SELECT, type ProjectRow } from './projectMapper';
import type { ProjectsDataResult } from './client';

/**
 * The same list as fetchLGUProjects (client.ts), read on the server while the
 * page is being built, so the dashboard arrives with its projects instead of
 * opening empty and fetching them from the browser. It uses the signed-in
 * person's session, so RLS decides what they see exactly as before. It cannot
 * be shared between people, so it is only cached for the one request.
 */
export const fetchLGUProjectsOnServer = cache(async (): Promise<ProjectsDataResult> => {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { projects: SAMPLE_LGU_PROJECTS, isSampleData: true };
  try {
    const { data, error } = await supabase
      .from('projects')
      .select(PROJECT_SELECT)
      .order('target_completion_date', { ascending: true, nullsFirst: false });
    if (error || !data) {
      console.error('[LGU Tracker] Failed to load projects on the server:', error?.message);
      return { projects: SAMPLE_LGU_PROJECTS, isSampleData: true, errorMessage: error?.message };
    }
    return { projects: (data as unknown as ProjectRow[]).map(mapProjectRow), isSampleData: false };
  } catch (err) {
    return {
      projects: SAMPLE_LGU_PROJECTS,
      isSampleData: true,
      errorMessage: err instanceof Error ? err.message : 'Unable to query Supabase projects table.',
    };
  }
});
