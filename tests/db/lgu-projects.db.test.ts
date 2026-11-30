import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import type { PGlite } from '@electric-sql/pglite';
import { USERS, as, createTestDb } from './pglite';

/**
 * Migration 20261130000200: which projects a Government Employee may edit, and
 * project documents. Local PGlite with a small Storage stand-in; never the hosted project.
 */

const PLANNER_B = '88888888-8888-8888-8888-888888888888';
let db: PGlite;
let own = '';
let legacy = '';
let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
const docPath = (project: string, by: string, name = 'permit.pdf') => `projects/${project}/${by}/${uuid()}-${name}`;

before(async () => {
  db = await createTestDb();
  await db.exec(`
    insert into auth.users (id, email) values ('${PLANNER_B}', 'planner-b@test.local');
    update public.profiles set role = 'planning_officer' where id = '${PLANNER_B}';
    insert into public.projects (reference_code, title, category, barangay)
      values ('LEGACY-1', 'Imported road project', 'infrastructure_public_works', 'Tubod');`);
  legacy = (await db.query<{ id: string }>(`select id from public.projects where reference_code = 'LEGACY-1'`)).rows[0].id;
  // Only the required fields: everything else is filled in later.
  const res = await as<{ id: string }>(db, 'authenticated', USERS.planner,
    `insert into public.projects (reference_code, title, category, barangay)
     values ('BP-NEW-1', 'Barangay hall repair', 'infrastructure_public_works', 'Unspecified') returning id`);
  assert.equal(res.error, undefined, String(res.error));
  own = res.rows[0].id;
});

const rename = (who: string, id: string, title: string) =>
  as<{ id: string }>(db, 'authenticated', who, `update public.projects set title = $2 where id = $1 returning id`, [id, title]);

test('a project added by hand needs only a title, a category and a place', async () => {
  const p = (await db.query<{ created_by: string; status: string; visibility: string; allocated_budget: string }>(
    `select created_by, status, visibility, allocated_budget from public.projects where id = '${own}'`)).rows[0];
  assert.equal(p.created_by, USERS.planner);
  assert.equal(p.status, 'planned');
  assert.equal(p.visibility, 'draft');
  assert.equal(Number(p.allocated_budget), 0);
});

test('a Government Employee edits their own project, and an admin edits any', async () => {
  assert.equal((await rename(USERS.planner, own, 'Barangay hall repair, phase 1')).rows?.length, 1);
  assert.equal((await rename(USERS.admin, own, 'Barangay hall repair')).rows?.length, 1);
});

test('LGU-005: another Government Employee cannot edit a project someone else created', async () => {
  const r = await rename(PLANNER_B, own, 'Hijacked');
  assert.equal(r.rows?.length ?? 0, 0);
  assert.equal((await db.query<{ title: string }>(`select title from public.projects where id = '${own}'`)).rows[0].title, 'Barangay hall repair');
  // Status changes go through the same rule.
  const s = await as(db, 'authenticated', PLANNER_B, `select public.change_project_status($1, 'completed')`, [own]);
  assert.equal(s.error?.code, '42501');
});

test('a project nobody owns yet (imported) can still be edited by any Government Employee', async () => {
  assert.equal((await rename(PLANNER_B, legacy, 'Imported road project (checked)')).rows?.length, 1);
  assert.equal((await rename(USERS.planner, legacy, 'Imported road project')).rows?.length, 1);
});

test('citizens cannot edit any project', async () => {
  assert.equal((await rename(USERS.citizen, own, 'x')).rows?.length ?? 0, 0);
  assert.equal((await rename(USERS.citizen, legacy, 'x')).rows?.length ?? 0, 0);
});

test('an engineer who is not assigned cannot edit; once assigned they can (their columns only)', async () => {
  assert.equal((await rename(USERS.engineer, own, 'x')).rows?.length ?? 0, 0);
  await db.exec(`insert into public.project_assignments (project_id, user_id, assignment_role) values ('${own}', '${USERS.engineer}', 'engineer')`);
  const ok = await as(db, 'authenticated', USERS.engineer, `update public.projects set progress_percentage = 40 where id = $1 returning id`, [own]);
  assert.equal(ok.rows?.length, 1);
});

const upload = (who: string, name: string) =>
  as(db, 'authenticated', who, `insert into storage.objects (bucket_id, name) values ('project-documents', $1)`, [name]);
const attach = (who: string, project: string, storagePath: string, mime = 'application/pdf', size = 300_000) =>
  as<{ id: string }>(db, 'authenticated', who,
    `insert into public.attachments (project_id, purpose, storage_path, file_name, mime_type, size_bytes)
     values ($1, 'project_document', $2, 'permit.pdf', $3, $4) returning id`, [project, storagePath, mime, size]);

test('LGU-003: the bucket is private and the owner can upload a document and record it', async () => {
  const b = (await db.query<{ public: boolean; file_size_limit: string }>(`select public, file_size_limit from storage.buckets where id = 'project-documents'`)).rows[0];
  assert.equal(b.public, false);
  assert.equal(Number(b.file_size_limit), 25 * 1024 * 1024);
  const p = docPath(own, USERS.planner);
  assert.equal((await upload(USERS.planner, p)).error, undefined);
  const a = await attach(USERS.planner, own, p);
  assert.equal(a.error, undefined, String(a.error));
});

test('documents only go to a project you manage, into your own folder', async () => {
  assert.equal((await upload(PLANNER_B, docPath(own, PLANNER_B))).error?.code, '42501');
  assert.equal((await upload(USERS.planner, docPath(own, PLANNER_B))).error?.code, '42501');
  assert.equal((await upload(USERS.citizen, docPath(own, USERS.citizen))).error?.code, '42501');
  assert.equal((await attach(PLANNER_B, own, docPath(own, PLANNER_B))).error?.code, '42501');
  assert.equal((await attach(USERS.citizen, own, docPath(own, USERS.citizen))).error?.code, '42501');
  assert.equal((await upload(USERS.planner, `projects/${own}/${USERS.planner}/../../x.pdf`)).error?.code, '42501');
});

test('only PDF, images, Word and Excel up to 25 MB are accepted', async () => {
  const p = docPath(own, USERS.planner, 'virus.exe');
  await upload(USERS.planner, p);
  assert.equal((await attach(USERS.planner, own, p, 'application/x-msdownload')).error?.code, '23514');
  const q = docPath(own, USERS.planner, 'huge.pdf');
  await upload(USERS.planner, q);
  assert.equal((await attach(USERS.planner, own, q, 'application/pdf', 26_214_401)).error?.code, '23514');
});

test('LGU-007: staff can read a project document, citizens and visitors cannot', async () => {
  const names = (who: string, role: 'authenticated' | 'anon' = 'authenticated') =>
    as<{ n: string }>(db, role, who === 'anon' ? null : who, `select count(*)::text n from public.attachments where project_id = '${own}' and purpose = 'project_document'`);
  assert.equal(Number((await names(USERS.planner)).rows![0].n), 1);
  assert.equal(Number((await names(PLANNER_B)).rows![0].n), 1, 'other staff can read it');
  assert.equal(Number((await names(USERS.admin)).rows![0].n), 1);
  assert.equal(Number((await names(USERS.citizen)).rows![0].n), 0);
  assert.equal(Number((await names('anon', 'anon')).rows![0].n), 0);
});
