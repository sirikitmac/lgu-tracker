-- =============================================================================
-- LGU Tracker · Migration · Projects added by hand appear in the project directory
-- =============================================================================
-- A project an LGU employee adds on the monitoring workspace lives in
-- public.projects, which the public directory (/projects, map list, BP) did not
-- read. This adds it as a fourth arm of public.project_directory:
--   source 'lgu_manual', agency 'LGU', record_id = the project's id.
-- Only PUBLISHED projects are listed (drafts stay with staff), whoever is
-- reading: the view filters visibility itself rather than relying on RLS, because
-- staff can read drafts through RLS. The other three arms are copied unchanged.
-- Same 34 columns in the same order and types; security_invoker and grants are
-- kept (create or replace). No table or policy changes.
-- =============================================================================

create or replace view public.project_directory
with (security_invoker = true)
as
select
  'dpwh_contracts'::text as source,
  contract_id as record_id,
  title, contract_name, category, status, region, province, provinces, municipality,
  implementing_office, contractor, budget, contract_amount, progress, start_date, completion_date, infra_year,
  to_tsvector('simple'::regconfig,
    contract_id || ' ' || coalesce(title, '') || ' ' || coalesce(contract_name, '') || ' ' ||
    coalesce(contractor, '') || ' ' || coalesce(implementing_office, '')) as search,
  latitude, longitude, contract_effectivity_date,
  'Contract amount'::text as amount_label,
  private.dpwh_status_key(status) as status_key,
  'DPWH'::text as agency,
  null::text as sector_category,
  null::text as sector_subcategory,
  null::text as location_precision,
  false as cost_adjusted,
  false as amount_needs_review,
  null::numeric as total_cost,
  null::text as project_owner,
  null::text as project_code,
  null::text as barangay
from public.dpwh_contracts
union all
select
  source,
  source_id,
  title, null::text, category, status, region, province,
  case when province is null then '{}'::text[] else array[province] end, municipality,
  implementing_office, null::text, amount, null::numeric, null::numeric, null::date, null::date, fiscal_year,
  to_tsvector('simple'::regconfig,
    source_id || ' ' || title || ' ' || coalesce(implementing_office, '') || ' ' || coalesce(program_name, '')),
  latitude, longitude, null::date,
  amount_label,
  private.dpwh_status_key(status),
  'DPWH'::text,
  null::text, null::text, null::text, false, false, null::numeric, null::text, null::text, null::text
from public.infrastructure_projects
union all
select
  'subaybayan_' || source_dataset,
  id,
  title,
  null::text,
  case sector_subcategory
    when 'Roads and bridges' then 'roads_highways'::public.dpwh_category
    when 'Water supply systems' then 'water_infrastructure'::public.dpwh_category
    when 'Public buildings' then 'buildings_facilities'::public.dpwh_category
    when 'Markets and multipurpose buildings' then 'buildings_facilities'::public.dpwh_category
    when 'Disaster mitigation and preparedness' then 'flood_control_drainage'::public.dpwh_category
    when 'Other public infrastructure' then 'other_infrastructure'::public.dpwh_category
    else 'uncategorized'::public.dpwh_category
  end,
  case status
    when 'completed' then 'completed'::public.dpwh_status
    when 'ongoing' then 'ongoing'::public.dpwh_status
    when 'not_yet_started' then 'not_yet_started'::public.dpwh_status
    when 'cancelled' then 'terminated'::public.dpwh_status
    else 'unknown'::public.dpwh_status
  end,
  private.subaybayan_region_label(region),
  private.subaybayan_province_label(province),
  case when province is null then '{}'::text[] else array[private.subaybayan_province_label(province)] end,
  citymun,
  null::text,
  contractor,
  null::numeric,
  case when total_cost_review then null else total_cost end,
  owpa,
  start_date,
  end_date,
  funding_year,
  to_tsvector('simple'::regconfig,
    id || ' ' || coalesce(project_code, '') || ' ' || title || ' ' || coalesce(contractor, '') || ' ' ||
    coalesce(citymun, '') || ' ' || coalesce(barangay, '') || ' ' || coalesce(province, '')),
  latitude, longitude, null::date,
  'Total project cost'::text,
  case status when 'cancelled' then 'terminated' when 'completed' then 'completed' when 'ongoing' then 'ongoing'
    when 'not_yet_started' then 'not_yet_started' else 'unknown' end,
  'DILG'::text,
  sector_category,
  sector_subcategory,
  location_precision,
  total_cost_basis is not null,
  total_cost_review,
  total_cost,
  project_owner,
  project_code,
  barangay
from public.subaybayan_projects
union all
select
  'lgu_manual'::text,
  p.id::text,
  p.title,
  null::text,
  case p.category
    when 'infrastructure_public_works' then 'other_infrastructure'::public.dpwh_category
    when 'disaster_risk_reduction' then 'flood_control_drainage'::public.dpwh_category
    else 'uncategorized'::public.dpwh_category
  end,
  case p.status
    when 'completed' then 'completed'::public.dpwh_status
    when 'in_progress' then 'ongoing'::public.dpwh_status
    when 'delayed' then 'ongoing'::public.dpwh_status
    when 'procurement' then 'for_procurement'::public.dpwh_status
    else 'not_yet_started'::public.dpwh_status
  end,
  p.region,
  null::text,
  '{}'::text[],
  p.municipality,
  nullif(p.implementing_office, ''),
  nullif(p.contractor_or_partner, ''),
  p.allocated_budget,
  null::numeric,
  p.progress_percentage::numeric,
  p.start_date,
  p.target_completion_date,
  extract(year from coalesce(p.start_date, p.target_completion_date, p.created_at))::smallint,
  to_tsvector('simple'::regconfig,
    p.reference_code || ' ' || p.title || ' ' || coalesce(p.barangay, '') || ' ' || coalesce(p.municipality, '') || ' ' ||
    coalesce(p.implementing_office, '') || ' ' || coalesce(p.contractor_or_partner, '')),
  p.latitude, p.longitude, null::date,
  'Allocated budget'::text,
  private.dpwh_status_key(case p.status
    when 'completed' then 'completed'::public.dpwh_status
    when 'in_progress' then 'ongoing'::public.dpwh_status
    when 'delayed' then 'ongoing'::public.dpwh_status
    when 'procurement' then 'for_procurement'::public.dpwh_status
    else 'not_yet_started'::public.dpwh_status
  end),
  'LGU'::text,
  null::text, null::text, null::text, false, false, null::numeric,
  nullif(p.implementing_office, ''),
  p.reference_code,
  p.barangay
from public.projects p
where p.visibility = 'published';

comment on view public.project_directory is
  'All project records, one row per record: DPWH contracts, BetterGov.ph infrastructure_projects, DILG SubayBAYAN, and published projects added by LGU staff (lgu_manual, agency LGU).';
