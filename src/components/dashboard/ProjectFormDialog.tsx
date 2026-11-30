'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import { createProject, updateProject } from '@/lib/actions/projects';
import {
  EMPTY_PROJECT_FORM,
  LIFECYCLE_OPTIONS,
  PROJECT_CATEGORY_OPTIONS,
  PROJECT_STATUS_OPTIONS,
  validateProjectForm,
  type ProjectFormErrors,
  type ProjectFormValues,
} from '@/lib/projects/form';
import { useToast } from '@/components/ui/Toast';
import { PROJECT_REGIONS, regionOptionLabel } from '@/lib/projects/regions';

const input =
  'w-full h-10 px-3 rounded-lg border border-line-strong bg-surface text-sm text-ink placeholder:text-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent-ink aria-[invalid=true]:border-danger-ink';
const textarea = `${input} h-auto py-2 leading-relaxed resize-y min-h-[88px]`;

function Field({
  label,
  hint,
  error,
  required,
  className = '',
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  required?: boolean;
  className?: string;
  children: (a: { id: string; describedBy: string | undefined; invalid: boolean }) => React.ReactNode;
}) {
  const id = useId();
  const describedBy = error ? `${id}-err` : hint ? `${id}-hint` : undefined;
  return (
    <div className={className}>
      <label htmlFor={id} className="block text-[13px] font-semibold text-ink mb-1.5">
        {label}
        {required ? <span className="text-danger-ink" aria-hidden="true"> *</span> : <span className="ml-1.5 font-normal text-muted">optional</span>}
      </label>
      {children({ id, describedBy, invalid: Boolean(error) })}
      {error ? (
        <p id={`${id}-err`} className="mt-1.5 text-xs text-danger-ink">{error}</p>
      ) : hint ? (
        <p id={`${id}-hint`} className="mt-1.5 text-xs text-muted">{hint}</p>
      ) : null}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-4">
      <legend className="text-xs font-semibold uppercase tracking-wide text-muted mb-3">{title}</legend>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">{children}</div>
    </fieldset>
  );
}

/**
 * Add a project by hand, or edit one. Only the title and the category are
 * required; every other field can stay empty and be filled in later.
 */
export function ProjectFormDialog({
  mode,
  projectId,
  initial,
  isAdmin = false,
  ownRegion = null,
  projectRegion = '',
  onClose,
  onSaved,
}: {
  mode: 'create' | 'edit';
  projectId?: string;
  initial?: ProjectFormValues;
  /** Administrators choose the project's region; everyone else's is their own and not editable here. */
  isAdmin?: boolean;
  ownRegion?: string | null;
  projectRegion?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const titleId = useId();
  const [values, setValues] = useState<ProjectFormValues>(initial ?? EMPTY_PROJECT_FORM);
  const [errors, setErrors] = useState<ProjectFormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [region, setRegion] = useState(projectRegion);
  const firstRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    firstRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose, saving]);

  const set = <K extends keyof ProjectFormValues>(key: K, value: ProjectFormValues[K]) => {
    setValues((v) => ({ ...v, [key]: value }));
    if (errors[key]) setErrors((e) => ({ ...e, [key]: undefined }));
  };
  const bind = (key: keyof ProjectFormValues) => ({
    value: values[key] as string,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => set(key, e.target.value as never),
  });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    const check = validateProjectForm(values);
    if (!check.ok) {
      setErrors(check.errors);
      document.getElementById(`${titleId}-form`)?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      return;
    }
    setSaving(true);
    const result =
      mode === 'edit' && projectId
        ? await updateProject(projectId, values, isAdmin ? region : undefined)
        : await createProject(values, isAdmin ? region : undefined);
    setSaving(false);
    if (!result.ok) {
      setFormError(result.error);
      return;
    }
    toast({ tone: 'success', title: mode === 'edit' ? 'Project saved' : 'Project added' });
    onSaved();
  }

  return (
    <div role="dialog" aria-modal="true" aria-labelledby={titleId} className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center sm:p-6">
      <div className="absolute inset-0 bg-slate-900/50 backdrop-blur-xs" onClick={() => !saving && onClose()} aria-hidden="true" />
      <form
        id={`${titleId}-form`}
        onSubmit={submit}
        noValidate
        className="relative z-10 flex flex-col w-full sm:max-w-3xl max-h-[94dvh] sm:max-h-[90dvh] bg-surface border border-line rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden"
      >
        <header className="flex items-start justify-between gap-4 px-5 sm:px-6 pt-5 pb-4 border-b border-line">
          <div className="min-w-0">
            <h2 id={titleId} className="font-display text-lg font-bold tracking-tight text-ink">
              {mode === 'edit' ? 'Edit project' : 'Add a project'}
            </h2>
            <p className="mt-1 text-[13px] text-muted">
              {mode === 'edit'
                ? 'Change what is out of date. Everything except the title and category can be left empty.'
                : 'Only the title and the category are needed to start. Add the rest later, whenever you have it.'}
            </p>
          </div>
          <button type="button" onClick={onClose} disabled={saving} aria-label="Close" className="min-w-10 min-h-10 inline-flex items-center justify-center rounded-lg text-muted hover:text-ink hover:bg-sunken cursor-pointer focus-visible:outline-2 focus-visible:outline-accent-ink">
            <X className="w-5 h-5" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto overscroll-contain px-5 sm:px-6 py-5 space-y-7">
          <Section title="The basics">
            <Field label="Project title" required error={errors.title} className="sm:col-span-2">
              {(a) => <input ref={firstRef} id={a.id} aria-invalid={a.invalid} aria-describedby={a.describedBy} className={input} placeholder="e.g. Barangay hall repair" maxLength={300} {...bind('title')} />}
            </Field>
            <Field label="Category" required error={errors.category}>
              {(a) => (
                <select id={a.id} aria-invalid={a.invalid} aria-describedby={a.describedBy} className={input} {...bind('category')}>
                  <option value="">Choose a category</option>
                  {PROJECT_CATEGORY_OPTIONS.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              )}
            </Field>
            <Field label="Status" error={errors.status}>
              {(a) => (
                <select id={a.id} aria-invalid={a.invalid} className={input} {...bind('status')}>
                  {PROJECT_STATUS_OPTIONS.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              )}
            </Field>
            <Field label="Stage" error={errors.lifecycleStage}>
              {(a) => (
                <select id={a.id} aria-invalid={a.invalid} className={input} {...bind('lifecycleStage')}>
                  {LIFECYCLE_OPTIONS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                </select>
              )}
            </Field>
            <Field label="Who can see it" error={errors.visibility} hint="A draft is visible to LGU staff only. Publish it when it is ready for the public.">
              {(a) => (
                <select id={a.id} aria-invalid={a.invalid} aria-describedby={a.describedBy} className={input} {...bind('visibility')}>
                  <option value="draft">Draft (staff only)</option>
                  <option value="published">Published (public)</option>
                </select>
              )}
            </Field>
            <Field label="Reference code" error={errors.referenceCode} hint={mode === 'edit' ? 'Leave as is to keep the current code.' : 'Leave empty and one is made for you.'}>
              {(a) => <input id={a.id} aria-invalid={a.invalid} aria-describedby={a.describedBy} className={input} placeholder="BP-2026-00001" {...bind('referenceCode')} />}
            </Field>
            <Field label="Description" error={errors.description} className="sm:col-span-2">
              {(a) => <textarea id={a.id} aria-invalid={a.invalid} className={textarea} placeholder="What the project is and what it will deliver" maxLength={5000} {...bind('description')} />}
            </Field>
          </Section>

          <Section title="Where">
            {isAdmin ? (
              <Field label="Region" hint="Government Employees in this region can edit the project." className="sm:col-span-2">
                {(a) => (
                  <select id={a.id} aria-describedby={a.describedBy} className={input} value={region} onChange={(e) => setRegion(e.target.value)}>
                    <option value="">No region (administrators only)</option>
                    {PROJECT_REGIONS.map((r) => <option key={r} value={r}>{regionOptionLabel(r)}</option>)}
                  </select>
                )}
              </Field>
            ) : (
              <p className="sm:col-span-2 text-[13px] text-muted">
                Region: <span className="font-semibold text-ink">{(mode === 'edit' ? projectRegion : ownRegion) || 'Not set'}</span>
                {' '}· set from your account, only an administrator can change it.
              </p>
            )}
            <Field label="Barangay" error={errors.barangay}>
              {(a) => <input id={a.id} aria-invalid={a.invalid} className={input} placeholder="e.g. Tubod" {...bind('barangay')} />}
            </Field>
            <Field label="Municipality / city" error={errors.municipality}>
              {(a) => <input id={a.id} aria-invalid={a.invalid} className={input} {...bind('municipality')} />}
            </Field>
            <Field label="Latitude" error={errors.latitude} hint="Together with longitude, puts the project on the map.">
              {(a) => <input id={a.id} inputMode="decimal" aria-invalid={a.invalid} aria-describedby={a.describedBy} className={input} placeholder="8.2280" {...bind('latitude')} />}
            </Field>
            <Field label="Longitude" error={errors.longitude}>
              {(a) => <input id={a.id} inputMode="decimal" aria-invalid={a.invalid} className={input} placeholder="124.2452" {...bind('longitude')} />}
            </Field>
          </Section>

          <Section title="Money and progress">
            <Field label="Allocated budget (₱)" error={errors.allocatedBudget}>
              {(a) => <input id={a.id} inputMode="decimal" aria-invalid={a.invalid} className={input} placeholder="1,500,000" {...bind('allocatedBudget')} />}
            </Field>
            <Field label="Disbursed so far (₱)" error={errors.disbursedBudget}>
              {(a) => <input id={a.id} inputMode="decimal" aria-invalid={a.invalid} className={input} placeholder="0" {...bind('disbursedBudget')} />}
            </Field>
            <Field label="Physical progress (%)" error={errors.progressPercentage}>
              {(a) => <input id={a.id} inputMode="numeric" aria-invalid={a.invalid} className={input} placeholder="0 to 100" {...bind('progressPercentage')} />}
            </Field>
          </Section>

          <Section title="Schedule">
            <Field label="Start date" error={errors.startDate}>
              {(a) => <input id={a.id} type="date" aria-invalid={a.invalid} className={input} {...bind('startDate')} />}
            </Field>
            <Field label="Target completion" error={errors.targetCompletionDate}>
              {(a) => <input id={a.id} type="date" aria-invalid={a.invalid} className={input} {...bind('targetCompletionDate')} />}
            </Field>
          </Section>

          <Section title="Who is involved">
            <Field label="Implementing office" error={errors.implementingOffice}>
              {(a) => <input id={a.id} aria-invalid={a.invalid} className={input} placeholder="e.g. City Engineer's Office" {...bind('implementingOffice')} />}
            </Field>
            <Field label="Contractor or partner" error={errors.contractorOrPartner}>
              {(a) => <input id={a.id} aria-invalid={a.invalid} className={input} {...bind('contractorOrPartner')} />}
            </Field>
            <Field label="Procurement mode" error={errors.procurementMode}>
              {(a) => <input id={a.id} aria-invalid={a.invalid} className={input} placeholder="e.g. Public bidding" {...bind('procurementMode')} />}
            </Field>
            <Field label="Beneficiaries" error={errors.beneficiaries}>
              {(a) => <input id={a.id} aria-invalid={a.invalid} className={input} placeholder="Who benefits" {...bind('beneficiaries')} />}
            </Field>
          </Section>
        </div>

        <footer className="px-5 sm:px-6 py-4 border-t border-line bg-surface">
          {formError && <p role="alert" className="mb-3 text-sm text-danger-ink">{formError}</p>}
          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3">
            <p className="text-xs text-muted"><span className="text-danger-ink">*</span> required</p>
            <div className="flex gap-2.5 sm:justify-end">
              <button type="button" onClick={onClose} disabled={saving} className="h-10 px-4 rounded-full border border-line-strong bg-surface text-sm font-semibold text-ink hover:bg-sunken cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-ink flex-1 sm:flex-none">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="inline-flex items-center justify-center gap-2 h-10 px-5 rounded-full bg-ink text-on-ink text-sm font-semibold hover:bg-ink-soft cursor-pointer disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-ink flex-1 sm:flex-none">
                {saving && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                {mode === 'edit' ? 'Save changes' : 'Add project'}
              </button>
            </div>
          </div>
        </footer>
      </form>
    </div>
  );
}
