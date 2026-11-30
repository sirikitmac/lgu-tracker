'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Download, FileText, Loader2, Trash2, Upload } from 'lucide-react';
import { getSupabaseBrowserClient } from '@/lib/supabase/browser';
import {
  DOCUMENT_ACCEPT,
  DOCUMENT_BUCKET,
  DOCUMENT_TYPES,
  documentMimeType,
  documentProblem,
  documentStoragePath,
  formatFileSize,
} from '@/lib/projects/documents';
import { useToast } from '@/components/ui/Toast';

interface DocumentRow {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  storagePath: string;
  uploadedBy: string;
  createdAt: string;
}

/**
 * The documents kept on a project (permits, plans, scope of work). LGU staff
 * can read them; people who can manage the project can also upload. Files sit
 * in a private bucket and open through a short-lived link.
 */
export function ProjectDocuments({
  projectId,
  userId,
  canUpload,
  isAdmin,
}: {
  projectId: string;
  userId: string;
  canUpload: boolean;
  isAdmin: boolean;
}) {
  const { toast } = useToast();
  const supabase = getSupabaseBrowserClient();
  const [rows, setRows] = useState<DocumentRow[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    if (!supabase) return;
    const { data, error } = await supabase
      .from('attachments')
      .select('id, file_name, mime_type, size_bytes, storage_path, uploaded_by, created_at')
      .eq('project_id', projectId)
      .eq('purpose', 'project_document')
      .order('created_at', { ascending: false });
    if (error) {
      setLoadError(true);
      setRows([]);
      return;
    }
    setLoadError(false);
    setRows(
      (data ?? []).map((r) => ({
        id: r.id as string,
        fileName: r.file_name as string,
        mimeType: r.mime_type as string,
        sizeBytes: Number(r.size_bytes),
        storagePath: r.storage_path as string,
        uploadedBy: r.uploaded_by as string,
        createdAt: (r.created_at as string).slice(0, 10),
      })),
    );
  }, [supabase, projectId]);

  useEffect(() => {
    setRows(null);
    void load();
  }, [load]);

  async function upload(files: FileList | null) {
    if (!supabase || !files?.length) return;
    setProblem(null);
    for (const file of Array.from(files)) {
      const bad = documentProblem(file);
      if (bad) {
        setProblem(`${file.name}: ${bad}`);
        continue;
      }
      setBusy('upload');
      const path = documentStoragePath(projectId, userId, crypto.randomUUID(), file.name);
      const mime = documentMimeType(file) as string;
      const { error: upErr } = await supabase.storage.from(DOCUMENT_BUCKET).upload(path, file, { contentType: mime, upsert: false });
      if (upErr) {
        setProblem(`${file.name} could not be uploaded. You may not have permission to add documents to this project.`);
        continue;
      }
      const { error: rowErr } = await supabase.from('attachments').insert({
        project_id: projectId,
        purpose: 'project_document',
        storage_path: path,
        file_name: file.name.slice(0, 255),
        mime_type: mime,
        size_bytes: file.size,
      });
      if (rowErr) {
        await supabase.storage.from(DOCUMENT_BUCKET).remove([path]); // do not leave a file nobody can see
        setProblem(`${file.name} could not be saved. You may not have permission to add documents to this project.`);
        continue;
      }
      toast({ tone: 'success', title: 'Document uploaded', description: file.name });
    }
    setBusy(null);
    if (fileRef.current) fileRef.current.value = '';
    await load();
  }

  async function open(row: DocumentRow) {
    if (!supabase) return;
    setBusy(row.id);
    const { data, error } = await supabase.storage.from(DOCUMENT_BUCKET).createSignedUrl(row.storagePath, 120, { download: row.fileName });
    setBusy(null);
    if (error || !data) {
      toast({ tone: 'error', title: 'Could not open the document', description: 'Try again in a moment.' });
      return;
    }
    window.location.assign(data.signedUrl);
  }

  async function remove(row: DocumentRow) {
    if (!supabase) return;
    setBusy(row.id);
    const { error } = await supabase.from('attachments').delete().eq('id', row.id);
    if (!error) await supabase.storage.from(DOCUMENT_BUCKET).remove([row.storagePath]);
    setBusy(null);
    if (error) {
      toast({ tone: 'error', title: 'Could not remove the document' });
      return;
    }
    toast({ tone: 'success', title: 'Document removed', description: row.fileName });
    await load();
  }

  return (
    <section aria-labelledby={`docs-${projectId}`} className="space-y-3 pt-4 border-t border-line">
      <div className="flex items-center justify-between gap-3">
        <h3 id={`docs-${projectId}`} className="text-xs font-semibold text-muted">Project documents</h3>
        {canUpload && (
          <>
            <input
              ref={fileRef}
              type="file"
              multiple
              accept={DOCUMENT_ACCEPT}
              className="sr-only"
              aria-label="Choose documents to upload"
              tabIndex={-1}
              onChange={(e) => void upload(e.target.files)}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={busy === 'upload'}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full border border-line-strong bg-surface text-xs font-semibold text-ink hover:bg-sunken cursor-pointer disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-ink"
            >
              {busy === 'upload' ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> : <Upload className="w-3.5 h-3.5" aria-hidden="true" />}
              Upload
            </button>
          </>
        )}
      </div>
      {problem && <p role="alert" className="text-xs text-danger-ink">{problem}</p>}

      {rows === null ? (
        <p className="text-xs text-muted" role="status">Loading documents…</p>
      ) : loadError ? (
        <p className="text-xs text-muted">Documents could not be loaded right now.</p>
      ) : rows.length === 0 ? (
        <p className="text-xs text-muted leading-relaxed">
          No documents yet.{canUpload ? ' Upload a PDF, image, Word or Excel file (up to 25 MB each).' : ''}
        </p>
      ) : (
        <ul className="space-y-2">
          {rows.map((row) => (
            <li key={row.id} className="flex items-center gap-3 p-3 rounded-lg border border-line bg-ground">
              <FileText className="w-4 h-4 text-accent-ink shrink-0" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-ink truncate">{row.fileName}</p>
                <p className="text-xs text-muted tabular-nums">{DOCUMENT_TYPES[row.mimeType] ?? 'File'} · {formatFileSize(row.sizeBytes)} · {row.createdAt}</p>
              </div>
              <button
                type="button"
                onClick={() => void open(row)}
                disabled={busy === row.id}
                aria-label={`Download ${row.fileName}`}
                className="min-w-9 min-h-9 inline-flex items-center justify-center rounded-lg text-ink hover:bg-sunken cursor-pointer focus-visible:outline-2 focus-visible:outline-accent-ink"
              >
                {busy === row.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
              </button>
              {(row.uploadedBy === userId || isAdmin) && (
                <button
                  type="button"
                  onClick={() => void remove(row)}
                  disabled={busy === row.id}
                  aria-label={`Remove ${row.fileName}`}
                  className="min-w-9 min-h-9 inline-flex items-center justify-center rounded-lg text-danger-ink hover:bg-danger-soft cursor-pointer focus-visible:outline-2 focus-visible:outline-danger-ink"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
