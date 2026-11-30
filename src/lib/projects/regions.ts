/**
 * The regions a Government Employee can be assigned to, and a project can sit
 * in. Same labels as the map and the DPWH directory (see regionPalette.ts) and
 * the same list the database accepts (private.valid_region).
 */
export const PROJECT_REGIONS: readonly string[] = [
  'National Capital Region',
  'Cordillera Administrative Region',
  'Region I',
  'Region II',
  'Region III',
  'Region IV-A',
  'Region IV-B',
  'Region V',
  'Region VI',
  'Negros Island Region',
  'Region VII',
  'Region VIII',
  'Region IX',
  'Region X',
  'Region XI',
  'Region XII',
  'Region XIII',
  'Bangsamoro Autonomous Region in Muslim Mindanao',
];

export const isProjectRegion = (value: unknown): value is string =>
  typeof value === 'string' && PROJECT_REGIONS.includes(value);

/** A region as the dropdown shows it: "Region X · Northern Mindanao". */
export { regionDisplayName as regionOptionLabel } from '@/lib/regionPalette';

/**
 * Whether the screen should offer Edit on a project. This only hides the button:
 * the database decides (region match, or assignment, or administrator).
 */
export function canEditInRegion(
  profile: { role: string; region: string | null },
  projectRegion: string | null | undefined,
): boolean {
  if (profile.role === 'super_admin' || profile.role === 'lgu_admin') return true;
  return profile.region !== null && projectRegion != null && projectRegion === profile.region;
}
