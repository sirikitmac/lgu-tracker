-- =============================================================================
-- LGU Tracker · Migration · Edit projects per region
-- =============================================================================
-- A Government Employee edits the projects in THEIR region, not just the ones
-- they created. The regions are the same ones the map colours by.
--   * profiles.region  : set by an administrator only (never by the user).
--   * projects.region  : stamped from the creator's region when a Government
--                        Employee adds a project; only an administrator can
--                        change it afterwards.
--   * can_manage_project: staff edit a project when it is in their region (or
--                        they are assigned to it). A project with no region
--                        (older imports) is edited by administrators only.
--                        This replaces the "created it / nobody owns it" rule
--                        of the previous migration.
-- A Government Employee without a region can still sign in and read, but cannot
-- add or edit projects until an administrator assigns one.
-- Additive: no table is rewritten.
-- =============================================================================

-- 1. The list of regions (same labels as the map and the DPWH directory) -------
create or replace function private.valid_region(r text)
returns boolean
language sql
immutable
parallel safe
as $$
  select r is null or r = any (array[
    'National Capital Region', 'Cordillera Administrative Region',
    'Region I', 'Region II', 'Region III', 'Region IV-A', 'Region IV-B', 'Region V',
    'Region VI', 'Negros Island Region', 'Region VII', 'Region VIII',
    'Region IX', 'Region X', 'Region XI', 'Region XII', 'Region XIII',
    'Bangsamoro Autonomous Region in Muslim Mindanao'
  ])
$$;
revoke execute on function private.valid_region(text) from public;
grant execute on function private.valid_region(text) to anon, authenticated, service_role;

alter table public.profiles add column region text;
alter table public.profiles add constraint profiles_region_check check (private.valid_region(region));
alter table public.projects add column region text;
alter table public.projects add constraint projects_region_check check (private.valid_region(region));
create index projects_region_idx on public.projects (region);

-- Existing records are all Iligan City, which is in Region X.
update public.projects set region = 'Region X' where municipality ilike 'Iligan%';

-- 2. Only an administrator sets a profile's region -------------------------------
create or replace function private.guard_profile_update()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  changed text[];
  actor_role public.app_role := private.current_app_role();
begin
  if not private.is_end_user_request() then
    return new;
  end if;

  changed := array_remove(private.changed_columns(to_jsonb(old), to_jsonb(new)), 'updated_at');

  if private.is_admin() then
    perform private.assert_columns_allowed(
      changed,
      array['full_name', 'role', 'organization_id', 'position_title', 'barangay', 'is_active',
            'can_decide_proposals', 'requested_role', 'account_type', 'claimed_organization',
            'avatar_path', 'avatar_preset', 'badge_label', 'badge_color', 'region'],
      'administrator'
    );

    if new.id = (select auth.uid())
       and (new.role is distinct from old.role
            or new.is_active is distinct from old.is_active
            or new.can_decide_proposals is distinct from old.can_decide_proposals) then
      raise exception 'Permission denied: administrators cannot change their own role, active status, or decision authority'
        using errcode = '42501';
    end if;

    if actor_role <> 'super_admin'
       and (old.role in ('super_admin', 'lgu_admin') or new.role in ('super_admin', 'lgu_admin'))
       and new.id <> (select auth.uid()) then
      raise exception 'Permission denied: only a super_admin can manage administrator accounts'
        using errcode = '42501';
    end if;

    -- A custom pill is yours alone: an administrator can set their own, never
    -- someone else's, and it goes when the account stops being an administrator.
    if new.id <> (select auth.uid())
       and (new.badge_label is distinct from old.badge_label or new.badge_color is distinct from old.badge_color) then
      raise exception 'Permission denied: you can only change your own badge' using errcode = '42501';
    end if;
    if new.role not in ('super_admin', 'lgu_admin') then
      new.badge_label := null;
      new.badge_color := null;
    end if;

    return new;
  end if;

  -- Everyone else: self-service fields only. account_type, claimed_organization,
  -- requested_role and region are deliberately excluded.
  perform private.assert_columns_allowed(
    changed,
    array['full_name', 'position_title', 'barangay', 'avatar_path', 'avatar_preset'],
    'profile owner'
  );
  return new;
end;
$$;

-- 3. Project writes: stamp the region on insert, lock it on update ---------------
create or replace function private.guard_project_write()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  changed text[];
  actor_role public.app_role;
  allowed text[];
  actor_region text;
begin
  if not private.is_end_user_request() then
    -- Trusted sessions may record a historical publication time.
    if new.visibility = 'published' and new.published_at is null then
      new.published_at := now();
    end if;
    return new;
  end if;

  actor_role := private.current_app_role();

  -- For end users published_at is database-controlled: it records the first
  -- time the project became published and ignores any client-supplied value.
  if tg_op = 'INSERT' then
    new.created_by := (select auth.uid());
    new.updated_by := (select auth.uid());
    new.published_at := case when new.visibility = 'published' then now() end;
    if actor_role in ('super_admin', 'lgu_admin') then
      return new; -- administrators may choose any region (or none)
    end if;
    select p.region into actor_region from public.profiles p where p.id = (select auth.uid());
    if actor_region is null then
      raise exception 'Permission denied: your account has no region yet. Ask an administrator to assign one before adding projects.'
        using errcode = '42501';
    end if;
    new.region := actor_region;
    return new;
  end if;

  new.updated_by := (select auth.uid());
  new.published_at := old.published_at;
  if new.visibility = 'published' and new.published_at is null then
    new.published_at := now();
  end if;

  changed := private.changed_columns(to_jsonb(old), to_jsonb(new));
  changed := array_remove(array_remove(array_remove(changed, 'updated_at'), 'updated_by'), 'published_at');

  -- id, created_at and created_by are never in any list, so nobody can change them.
  allowed := case
    when actor_role in ('super_admin', 'lgu_admin', 'planning_officer') then array[
      'reference_code', 'title', 'description', 'category', 'status', 'lifecycle_stage',
      'visibility', 'barangay', 'municipality', 'latitude', 'longitude', 'implementing_office',
      'contractor_or_partner', 'procurement_mode', 'allocated_budget', 'disbursed_budget',
      'progress_percentage', 'start_date', 'target_completion_date', 'actual_completion_date',
      'beneficiaries', 'image_url', 'image_caption', 'proposal_id']
    when actor_role = 'budget_officer' then array['allocated_budget', 'disbursed_budget']
    when actor_role = 'bac_member' then array['procurement_mode', 'contractor_or_partner', 'status', 'lifecycle_stage']
    when actor_role = 'project_engineer' then array[
      'status', 'lifecycle_stage', 'progress_percentage', 'actual_completion_date',
      'latitude', 'longitude', 'image_url', 'image_caption']
    else array[]::text[]
  end;
  if actor_role in ('super_admin', 'lgu_admin') then
    allowed := allowed || array['region'];
  end if;

  perform private.assert_columns_allowed(changed, allowed, coalesce(actor_role::text, 'anonymous user'));
  return new;
end;
$$;

-- 4. Who may edit one project ------------------------------------------------------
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
          select 1
          from public.projects p
          join public.profiles me on me.id = (select auth.uid())
          where p.id = p_project_id
            and p.region is not null
            and p.region = me.region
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
