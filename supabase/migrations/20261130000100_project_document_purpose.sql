-- =============================================================================
-- LGU Tracker · Migration · New attachment purpose: project_document
-- =============================================================================
-- Government Employees keep general documents on a project (permits, plans,
-- scope of work, certificates). The existing purposes belong to the older,
-- narrower roles (budget, procurement, monitoring). The new value is added on
-- its own, in its own migration, because Postgres does not allow a value added
-- inside a transaction to be used until that transaction has committed; the
-- next migration uses it.
-- =============================================================================

alter type public.attachment_purpose add value if not exists 'project_document';
