-- =============================================================================
-- LGU Tracker · Migration · LGU project management
-- =============================================================================
-- What a Government Employee (planning_officer) can do with projects, now with
-- screens to match:
--   1. Add a project by hand and edit it. The columns they may write were already
--      limited by private.guard_project_write; what changes here is WHICH projects.
--   2. Own projects. A Government Employee may edit a project they created, one
--      they are assigned to, or one nobody owns yet (created_by is null, i.e.
--      records that came from an import or the seed data). They may NOT edit a
--      project another staff member created. Admins and Super Admins edit any.
--      Project engineers keep editing only the projects they are assigned to.
--   3. Project documents. Staff can upload and read general documents on a
--      project they can manage (purpose 'project_document': PDF, JPEG, PNG,
--      WebP, Word or Excel, 25 MB each, as the attachments table already
--      enforces). Documents are not public: staff and assigned people read them.
--      Files live in a private Storage bucket and are opened with short-lived
--      signed links.
-- Additive: no table is rewritten and no existing row changes.
-- =============================================================================

-- 1. Who may edit one project -------------------------------------------------
create or replace function private.can_manage_project(p_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    private.is_admin()
    or (
      private.has_any_role(array['planning_officer', 'budget_officer', 'bac_member']::public.app_role[])
      and (
        exists (
          select 1 from public.projects p
          where p.id = p_project_id
            and (p.created_by is null or p.created_by = (select auth.uid()))
        )
        or private.is_assigned_to_project(p_project_id)
      )
    )
    or (
      private.has_any_role(array['project_engineer']::public.app_role[])
      and private.is_assigned_to_project(p_project_id)
    );
$$;
revoke execute on function private.can_manage_project(uuid) from public;
grant execute on function private.can_manage_project(uuid) to anon, authenticated, service_role;

drop policy "projects: authorized roles update" on public.projects;
create policy "projects: roles update the projects they manage"
  on public.projects for update
  to authenticated
  using ((select private.can_manage_project(id)))
  with check ((select private.can_manage_project(id)));

-- 2. Project documents as an attachment purpose ---------------------------------
alter table public.attachments drop constraint attachments_purpose_parent_check;
alter table public.attachments add constraint attachments_purpose_parent_check check (
  case purpose
    when 'proposal_document'    then proposal_id is not null
    when 'decision_document'    then proposal_id is not null
    when 'budget_document'      then project_id is not null
    when 'procurement_document' then project_id is not null
    when 'monitoring_evidence'  then project_id is not null
    when 'project_document'     then project_id is not null
    when 'inspection_evidence'  then report_id is not null
    when 'progress_evidence'    then report_id is not null
    when 'concern_evidence'     then report_id is not null
    else false
  end
);

create or replace function private.can_upload_attachment(
  p_purpose public.attachment_purpose,
  p_project_id uuid,
  p_proposal_id uuid,
  p_report_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.current_app_role() is not null
     and (
       private.is_admin()
       or case p_purpose
         when 'proposal_document' then
           private.has_any_role(array['planning_officer']::public.app_role[])
           and exists (
             select 1 from public.proposals pr
             where pr.id = p_proposal_id
               and pr.proposed_by = (select auth.uid())
               and pr.status not in ('approved', 'rejected'))
         when 'decision_document' then
           private.is_proposal_decider()
           and exists (
             select 1 from public.proposals pr
             where pr.id = p_proposal_id
               and pr.proposed_by <> (select auth.uid())
               and pr.status <> 'draft')
         when 'project_document' then
           private.has_any_role(array['planning_officer']::public.app_role[])
           and private.can_manage_project(p_project_id)
         when 'budget_document' then
           private.has_any_role(array['budget_officer']::public.app_role[])
         when 'procurement_document' then
           private.has_any_role(array['bac_member']::public.app_role[])
         when 'monitoring_evidence' then
           private.has_project_assignment(p_project_id, array['monitor']::public.assignment_role[])
         when 'inspection_evidence' then
           exists (
             select 1 from public.reports r
             where r.id = p_report_id
               and r.report_type = 'inspection_report'
               and private.can_file_inspection(r.project_id))
         when 'progress_evidence' then
           exists (
             select 1 from public.reports r
             where r.id = p_report_id
               and r.report_type = 'progress_report'
               and (private.is_assigned_to_project(r.project_id) or private.can_handle_report(r.project_id)))
         when 'concern_evidence' then
           exists (
             select 1 from public.reports r
             where r.id = p_report_id
               and r.report_type = 'citizen_concern'
               and r.submitted_by = (select auth.uid())
               and r.status = 'submitted')
         else false
       end
     );
$$;

-- 3. Storage: a private bucket, readable only through the attachments row ----------
do $$
begin
  if not exists (select 1 from pg_namespace where nspname = 'storage') then
    return;
  end if;

  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('project-documents', 'project-documents', false, 26214400, array[
    'application/pdf', 'image/jpeg', 'image/png', 'image/webp',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
  on conflict (id) do update
    set public = false,
        file_size_limit = excluded.file_size_limit,
        allowed_mime_types = excluded.allowed_mime_types;

  -- Upload into your own folder of a project you may add documents to:
  --   projects/{project id}/{your account id}/{uuid}-{file name}
  execute $p$
    create policy "project documents: upload to a project you manage"
      on storage.objects for insert
      to authenticated
      with check (
        bucket_id = 'project-documents'
        and case
          when name ~ '^projects/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-[A-Za-z0-9_-][A-Za-z0-9._-]{0,199}$'
          then split_part(name, '/', 3) = (select auth.uid())::text
               and private.can_upload_attachment('project_document', split_part(name, '/', 2)::uuid, null, null)
          else false
        end
      )
  $p$;

  -- Read a file only when you can read its attachments row (RLS applies there).
  execute $p$
    create policy "project documents: read what you can read"
      on storage.objects for select
      to authenticated
      using (
        bucket_id = 'project-documents'
        and (
          split_part(name, '/', 3) = (select auth.uid())::text
          or exists (select 1 from public.attachments a where a.storage_path = storage.objects.name)
        )
      )
  $p$;

  -- Take back your own upload, or an admin removes any.
  execute $p$
    create policy "project documents: remove your own upload"
      on storage.objects for delete
      to authenticated
      using (
        bucket_id = 'project-documents'
        and (split_part(name, '/', 3) = (select auth.uid())::text or (select private.is_admin()))
      )
  $p$;
end $$;
