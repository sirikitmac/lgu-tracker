/**
 * Documents on a project (permits, plans, scope of work, certificates). Pure
 * helpers: what a file may be, and where it is stored. The same limits are
 * enforced again by the database and the storage bucket.
 */

export const DOCUMENT_BUCKET = 'project-documents';
export const DOCUMENT_MAX_BYTES = 25 * 1024 * 1024;

export const DOCUMENT_TYPES: Readonly<Record<string, string>> = {
  'application/pdf': 'PDF',
  'image/jpeg': 'Image',
  'image/png': 'Image',
  'image/webp': 'Image',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'Word',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'Excel',
};
export const DOCUMENT_ACCEPT = '.pdf,.jpg,.jpeg,.png,.webp,.docx,.xlsx';

const EXTENSION_TYPES: Readonly<Record<string, string>> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

/** The MIME type to store: the browser's when it is one we accept, else guessed from the extension. */
export function documentMimeType(file: { type: string; name: string }): string | null {
  if (DOCUMENT_TYPES[file.type]) return file.type;
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  return EXTENSION_TYPES[ext] ?? null;
}

/** null when the file is fine, otherwise the sentence to show. */
export function documentProblem(file: { type: string; name: string; size: number }): string | null {
  if (!documentMimeType(file)) return 'Use a PDF, an image (JPEG, PNG, WebP), a Word file (.docx) or an Excel file (.xlsx).';
  if (file.size <= 0) return 'This file is empty.';
  if (file.size > DOCUMENT_MAX_BYTES) return 'Each file can be at most 25 MB.';
  return null;
}

/** A file name that is safe inside a storage path; keeps the extension. */
export function safeDocumentName(name: string): string {
  const leaf = name.split(/[\\/]/).pop() ?? '';
  const dot = leaf.lastIndexOf('.');
  const stem = dot > 0 ? leaf.slice(0, dot) : leaf;
  const ext = dot > 0 ? leaf.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8) : '';
  const clean = stem.normalize('NFKD').replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'document';
  return ext ? `${clean}.${ext}` : clean;
}

/** projects/{project id}/{account id}/{uuid}-{name}: the shape the storage policy accepts. */
export function documentStoragePath(projectId: string, userId: string, uuid: string, fileName: string): string {
  return `projects/${projectId}/${userId}/${uuid}-${safeDocumentName(fileName)}`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
