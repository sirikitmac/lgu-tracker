import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EMPTY_PROJECT_FORM, UNSPECIFIED_PLACE, generateReferenceCode, parseNumber, validateProjectForm, type ProjectFormValues } from '@/lib/projects/form';

const base = (over: Partial<ProjectFormValues> = {}): ProjectFormValues => ({
  ...EMPTY_PROJECT_FORM,
  title: 'Barangay hall repair',
  category: 'Infrastructure and Public Works',
  ...over,
});

test('only a title and a category are required: everything else may be left for later', () => {
  const r = validateProjectForm(base());
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.data.barangay, UNSPECIFIED_PLACE);
  assert.equal(r.data.municipality, 'Iligan City');
  assert.equal(r.data.status, 'Planned');
  assert.equal(r.data.visibility, 'draft');
  assert.equal(r.data.allocated_budget, 0);
  assert.equal(r.data.progress_percentage, 0);
  assert.equal(r.data.latitude, null);
  assert.equal(r.data.start_date, null);
  assert.equal('reference_code' in r.data, false);
});

test('a missing or too-short title and a missing category are the only blockers on an empty form', () => {
  const r = validateProjectForm(EMPTY_PROJECT_FORM);
  assert.ok(!r.ok);
  if (r.ok) return;
  assert.deepEqual(Object.keys(r.errors).sort(), ['category', 'title']);
  assert.ok(!validateProjectForm(base({ title: 'ab' })).ok);
});

test('money accepts pesos as typed and rejects nonsense', () => {
  const r = validateProjectForm(base({ allocatedBudget: '₱ 1,250,000.50', disbursedBudget: '500000' }));
  assert.ok(r.ok);
  if (r.ok) { assert.equal(r.data.allocated_budget, 1250000.5); assert.equal(r.data.disbursed_budget, 500000); }
  assert.ok(!validateProjectForm(base({ allocatedBudget: 'lots' })).ok);
  assert.ok(!validateProjectForm(base({ allocatedBudget: '-5' })).ok);
  assert.ok(!validateProjectForm(base({ allocatedBudget: '1000', disbursedBudget: '2000' })).ok, 'disbursed more than allocated');
  assert.ok(validateProjectForm(base({ disbursedBudget: '2000' })).ok, 'no allocation yet is fine');
});

test('coordinates come as a pair and stay in range', () => {
  assert.ok(validateProjectForm(base({ latitude: '8.2280', longitude: '124.2452' })).ok);
  assert.ok(!validateProjectForm(base({ latitude: '8.2280' })).ok, 'latitude without longitude');
  assert.ok(!validateProjectForm(base({ latitude: '91', longitude: '124' })).ok);
  assert.ok(!validateProjectForm(base({ latitude: '8', longitude: '181' })).ok);
});

test('progress is a whole number 0 to 100 and dates must be real and in order', () => {
  assert.ok(validateProjectForm(base({ progressPercentage: '45' })).ok);
  for (const bad of ['101', '-1', '4.5', 'half']) assert.ok(!validateProjectForm(base({ progressPercentage: bad })).ok, bad);
  assert.ok(!validateProjectForm(base({ startDate: '2026-02-30' })).ok);
  assert.ok(!validateProjectForm(base({ startDate: '2026-06-01', targetCompletionDate: '2026-05-01' })).ok);
  assert.ok(validateProjectForm(base({ startDate: '2026-05-01', targetCompletionDate: '2026-05-01' })).ok);
  assert.ok(validateProjectForm(base({ targetCompletionDate: '2026-05-01' })).ok, 'one date alone is fine');
});

test('a custom reference code is checked, an empty one is left for the server to make', () => {
  assert.ok(!validateProjectForm(base({ referenceCode: 'ab' })).ok);
  const r = validateProjectForm(base({ referenceCode: '  LGU-2026-001 ' }));
  assert.ok(r.ok);
  if (r.ok) assert.equal(r.data.reference_code, 'LGU-2026-001');
});

test('untrusted input from the server action is coerced, not trusted', () => {
  const r = validateProjectForm({ ...base(), status: 'Hacked' as never });
  assert.ok(!r.ok);
  assert.ok(validateProjectForm(null as never).ok === false);
  assert.ok(!validateProjectForm({ ...base(), category: 'Casinos' as never }).ok);
});

test('helpers: parseNumber and reference codes', () => {
  assert.equal(parseNumber('1,000.5'), 1000.5);
  assert.equal(parseNumber('abc'), null);
  assert.equal(generateReferenceCode(new Date('2026-11-30T00:00:00Z'), () => 0.48213), 'BP-2026-48213');
  assert.match(generateReferenceCode(), /^BP-\d{4}-\d{5}$/);
});

import { DOCUMENT_MAX_BYTES, documentMimeType, documentProblem, documentStoragePath, formatFileSize, safeDocumentName } from '@/lib/projects/documents';

test('documents: only the allowed kinds, up to 25 MB', () => {
  assert.equal(documentProblem({ type: 'application/pdf', name: 'permit.pdf', size: 1000 }), null);
  assert.equal(documentProblem({ type: '', name: 'plan.XLSX', size: 1000 }), null, 'type guessed from the extension');
  assert.equal(documentMimeType({ type: '', name: 'scope.docx' }), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  assert.ok(documentProblem({ type: 'application/x-msdownload', name: 'run.exe', size: 1000 }));
  assert.ok(documentProblem({ type: 'application/pdf', name: 'a.pdf', size: DOCUMENT_MAX_BYTES + 1 }));
  assert.ok(documentProblem({ type: 'application/pdf', name: 'a.pdf', size: 0 }));
});

test('documents: names and paths are safe and match the storage policy shape', () => {
  assert.equal(safeDocumentName('Permit (final) #2.PDF'), 'Permit-final-2.pdf');
  assert.equal(safeDocumentName('../../etc/passwd'), 'passwd');
  assert.equal(safeDocumentName('???.pdf'), 'document.pdf');
  const p = documentStoragePath('11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', '33333333-3333-4333-8333-333333333333', 'Plan A.pdf');
  assert.match(p, /^projects\/[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f-]{36}-[A-Za-z0-9_-][A-Za-z0-9._-]{0,199}$/);
  assert.equal(formatFileSize(512), '512 B');
  assert.equal(formatFileSize(2 * 1024 * 1024), '2.0 MB');
});

import { PROJECT_REGIONS, canEditInRegion, isProjectRegion } from '@/lib/projects/regions';
import { COLORED_REGIONS, regionInfo } from '@/lib/regionPalette';

test('regions: the list is the map\'s list, and edit rights follow the region', () => {
  assert.equal(PROJECT_REGIONS.length, 18);
  for (const r of COLORED_REGIONS) assert.ok(PROJECT_REGIONS.includes(r), `${r} is on the map but not in the list`);
  for (const r of PROJECT_REGIONS) assert.notEqual(regionInfo(r).name, 'Region not reported');
  assert.ok(isProjectRegion('Region X'));
  assert.ok(!isProjectRegion('Region 99'));
  assert.ok(!isProjectRegion(''));
  const planner = { role: 'planning_officer', region: 'Region X' };
  assert.equal(canEditInRegion(planner, 'Region X'), true);
  assert.equal(canEditInRegion(planner, 'Region VII'), false);
  assert.equal(canEditInRegion(planner, null), false);
  assert.equal(canEditInRegion({ role: 'planning_officer', region: null }, 'Region X'), false);
  assert.equal(canEditInRegion({ role: 'lgu_admin', region: null }, null), true);
});
