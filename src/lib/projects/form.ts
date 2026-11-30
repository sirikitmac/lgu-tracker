import type { LifecycleStageId, ProjectCategory, ProjectStatus } from '@/types/project';

/**
 * The "add / edit a project" form: its values, defaults and rules. Pure, so the
 * browser (to show messages as you type) and the server action (the real check)
 * apply exactly the same rules.
 *
 * Only the title and the category are required. Everything else may be left
 * empty and filled in later; an empty field is stored as the column's default.
 */

export type ProjectVisibility = 'draft' | 'published';

export const PROJECT_CATEGORY_OPTIONS: readonly ProjectCategory[] = [
  'Infrastructure and Public Works',
  'Education and Youth Development',
  'Disaster Risk Reduction and Management',
  'Health and Sanitation',
];
export const PROJECT_STATUS_OPTIONS: readonly ProjectStatus[] = ['Planned', 'Procurement', 'In Progress', 'Delayed', 'Completed'];
export const LIFECYCLE_OPTIONS: ReadonlyArray<{ id: LifecycleStageId; label: string }> = [
  { id: 'planning', label: 'Planning' },
  { id: 'procurement', label: 'Procurement' },
  { id: 'implementation', label: 'Implementation' },
  { id: 'completion', label: 'Completion' },
];

/** Shown where a place was left out; stored so the column's not-null rule holds. */
export const UNSPECIFIED_PLACE = 'Unspecified';

/** Every field is text, as typed into the form. */
export interface ProjectFormValues {
  referenceCode: string;
  title: string;
  category: ProjectCategory | '';
  description: string;
  status: ProjectStatus;
  lifecycleStage: LifecycleStageId;
  visibility: ProjectVisibility;
  barangay: string;
  municipality: string;
  latitude: string;
  longitude: string;
  implementingOffice: string;
  contractorOrPartner: string;
  procurementMode: string;
  allocatedBudget: string;
  disbursedBudget: string;
  progressPercentage: string;
  startDate: string;
  targetCompletionDate: string;
  beneficiaries: string;
}

export const EMPTY_PROJECT_FORM: ProjectFormValues = {
  referenceCode: '',
  title: '',
  category: '',
  description: '',
  status: 'Planned',
  lifecycleStage: 'planning',
  visibility: 'draft',
  barangay: '',
  municipality: 'Iligan City',
  latitude: '',
  longitude: '',
  implementingOffice: '',
  contractorOrPartner: '',
  procurementMode: '',
  allocatedBudget: '',
  disbursedBudget: '',
  progressPercentage: '',
  startDate: '',
  targetCompletionDate: '',
  beneficiaries: '',
};

export type ProjectFormErrors = Partial<Record<keyof ProjectFormValues, string>>;

/** The columns to write, in the database's names. Left-out optional fields are simply not here (insert uses defaults). */
export interface ProjectWrite {
  reference_code?: string;
  title: string;
  category?: ProjectCategory;
  description: string;
  status: ProjectStatus;
  lifecycle_stage: LifecycleStageId;
  visibility: ProjectVisibility;
  barangay: string;
  municipality: string;
  latitude: number | null;
  longitude: number | null;
  implementing_office: string;
  contractor_or_partner: string;
  procurement_mode: string;
  allocated_budget: number;
  disbursed_budget: number;
  progress_percentage: number;
  start_date: string | null;
  target_completion_date: string | null;
  beneficiaries: string;
}

const MAX_MONEY = 999_999_999_999.99; // numeric(15, 2)
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function validDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** A plain decimal number as typed ("1,250,000.50" and "₱ 1250000" both work); null when it is not one. */
export function parseNumber(value: string): number | null {
  const cleaned = value.replace(/[₱,\s]/g, '');
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
  return Number(cleaned);
}

export function validateProjectForm(
  input: ProjectFormValues,
): { ok: true; data: ProjectWrite } | { ok: false; errors: ProjectFormErrors } {
  const v = Object.fromEntries(
    (Object.keys(EMPTY_PROJECT_FORM) as Array<keyof ProjectFormValues>).map((k) => [k, typeof input?.[k] === 'string' ? (input[k] as string).trim() : String(EMPTY_PROJECT_FORM[k])]),
  ) as unknown as ProjectFormValues;
  const errors: ProjectFormErrors = {};

  if (v.title.length < 3) errors.title = 'Give the project a title of at least 3 characters.';
  else if (v.title.length > 300) errors.title = 'The title can be at most 300 characters.';
  if (!PROJECT_CATEGORY_OPTIONS.includes(v.category as ProjectCategory)) errors.category = 'Choose a category.';
  if (v.referenceCode && (v.referenceCode.length < 3 || v.referenceCode.length > 50)) errors.referenceCode = 'A reference code is 3 to 50 characters. Leave it empty to get one automatically.';
  if (v.description.length > 5000) errors.description = 'The description can be at most 5,000 characters.';
  if (!PROJECT_STATUS_OPTIONS.includes(v.status)) errors.status = 'Choose a status.';
  if (!LIFECYCLE_OPTIONS.some((s) => s.id === v.lifecycleStage)) errors.lifecycleStage = 'Choose a stage.';
  if (v.visibility !== 'draft' && v.visibility !== 'published') errors.visibility = 'Choose who can see it.';
  for (const key of ['barangay', 'municipality', 'implementingOffice', 'contractorOrPartner', 'procurementMode'] as const) {
    if (v[key].length > 200) errors[key] = 'That is too long (at most 200 characters).';
  }
  if (v.beneficiaries.length > 1000) errors.beneficiaries = 'That is too long (at most 1,000 characters).';

  let latitude: number | null = null;
  let longitude: number | null = null;
  if (v.latitude || v.longitude) {
    latitude = parseNumber(v.latitude);
    longitude = parseNumber(v.longitude);
    if (latitude === null || latitude < -90 || latitude > 90) errors.latitude = 'Latitude is a number between -90 and 90 (Iligan is about 8.2).';
    if (longitude === null || longitude < -180 || longitude > 180) errors.longitude = 'Longitude is a number between -180 and 180 (Iligan is about 124.2).';
  }

  const money = (value: string, key: 'allocatedBudget' | 'disbursedBudget'): number => {
    if (!value) return 0;
    const n = parseNumber(value);
    if (n === null || n < 0 || n > MAX_MONEY) {
      errors[key] = 'Enter an amount in pesos, zero or more.';
      return 0;
    }
    return Math.round(n * 100) / 100;
  };
  const allocated = money(v.allocatedBudget, 'allocatedBudget');
  const disbursed = money(v.disbursedBudget, 'disbursedBudget');
  if (!errors.allocatedBudget && !errors.disbursedBudget && allocated > 0 && disbursed > allocated) {
    errors.disbursedBudget = 'The amount disbursed cannot be more than the allocated budget.';
  }

  let progress = 0;
  if (v.progressPercentage) {
    const n = parseNumber(v.progressPercentage);
    if (n === null || !Number.isInteger(n) || n < 0 || n > 100) errors.progressPercentage = 'Progress is a whole number from 0 to 100.';
    else progress = n;
  }

  if (v.startDate && !validDate(v.startDate)) errors.startDate = 'Enter a valid date.';
  if (v.targetCompletionDate && !validDate(v.targetCompletionDate)) errors.targetCompletionDate = 'Enter a valid date.';
  if (!errors.startDate && !errors.targetCompletionDate && v.startDate && v.targetCompletionDate && v.targetCompletionDate < v.startDate) {
    errors.targetCompletionDate = 'The target date cannot be before the start date.';
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    data: {
      ...(v.referenceCode ? { reference_code: v.referenceCode } : {}),
      title: v.title,
      category: v.category as ProjectCategory,
      description: v.description,
      status: v.status,
      lifecycle_stage: v.lifecycleStage,
      visibility: v.visibility,
      barangay: v.barangay || UNSPECIFIED_PLACE,
      municipality: v.municipality || 'Iligan City',
      latitude,
      longitude,
      implementing_office: v.implementingOffice,
      contractor_or_partner: v.contractorOrPartner,
      procurement_mode: v.procurementMode,
      allocated_budget: allocated,
      disbursed_budget: disbursed,
      progress_percentage: progress,
      start_date: v.startDate || null,
      target_completion_date: v.targetCompletionDate || null,
      beneficiaries: v.beneficiaries,
    },
  };
}

/** A reference code for a project added by hand: BP-2026-48213. The server retries on the rare clash. */
export function generateReferenceCode(now = new Date(), random = Math.random): string {
  return `BP-${now.getUTCFullYear()}-${String(Math.floor(random() * 100000)).padStart(5, '0')}`;
}

/** The form's starting values for editing a project already on the list. */
export function projectToFormValues(p: {
  referenceCode: string; title: string; category: ProjectCategory; description: string; status: ProjectStatus;
  lifecycleStage: LifecycleStageId; visibility?: ProjectVisibility; barangay: string; municipality: string;
  latitude?: number | null; longitude?: number | null; implementingOffice: string; contractorOrPartner: string;
  procurementMode: string; allocatedBudget: number; disbursedBudget: number; progressPercentage: number;
  startDate: string; targetCompletionDate: string; beneficiaries: string;
}): ProjectFormValues {
  const money = (n: number) => (n > 0 ? String(n) : '');
  return {
    referenceCode: p.referenceCode,
    title: p.title,
    category: p.category,
    description: p.description,
    status: p.status,
    lifecycleStage: p.lifecycleStage,
    visibility: p.visibility ?? 'draft',
    barangay: p.barangay === UNSPECIFIED_PLACE ? '' : p.barangay,
    municipality: p.municipality,
    latitude: p.latitude == null ? '' : String(p.latitude),
    longitude: p.longitude == null ? '' : String(p.longitude),
    implementingOffice: p.implementingOffice,
    contractorOrPartner: p.contractorOrPartner,
    procurementMode: p.procurementMode,
    allocatedBudget: money(p.allocatedBudget),
    disbursedBudget: money(p.disbursedBudget),
    progressPercentage: String(p.progressPercentage),
    startDate: p.startDate,
    targetCompletionDate: p.targetCompletionDate,
    beneficiaries: p.beneficiaries,
  };
}
