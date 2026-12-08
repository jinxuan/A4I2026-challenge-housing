/**
 * Tenant-provided documents: photos, PDFs, Word files, text.
 *
 * Everything here runs in the browser. Files are never uploaded to NYC Open Data,
 * and they are attached to the brief on the client, so they are not sent to the
 * agent either. Content per document comes from:
 *   - PDF with a text layer → extracted text (pdf.js)
 *   - .docx                → extracted text (mammoth)
 *   - .txt / .md / .csv    → read directly
 *   - photos, scanned PDFs, legacy .doc → no automatic text; the counselor types a
 *     description. (OCR / image description would need a backend vision model.)
 * The content is always editable, and the brief labels where it came from.
 */
import type { DocKind, TenantDocument } from '../types';
import { uid } from './format';

export const DOC_KINDS: Record<DocKind, string> = {
  photo: 'Photo of conditions',
  court: 'Court papers / notice',
  lease: 'Lease or rental agreement',
  rent: 'Rent receipt or ledger',
  correspondence: 'Landlord correspondence',
  other: 'Other',
};

export const DOC_ACCEPT = 'image/*,.pdf,.docx,.doc,.txt,.md,.csv,.rtf';
export const MAX_FILE_BYTES = 15 * 1024 * 1024;
export const MAX_DOCS = 12;
const MAX_CHARS = 20000;
const MAX_PDF_PAGES = 40;
const IMAGE_MAX_EDGE = 1280;

export function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function guessKind(name: string, isImage: boolean): DocKind {
  const n = name.toLowerCase();
  if (/notice|summons|petition|court|eviction|hearing/.test(n)) return 'court';
  if (/lease|agreement/.test(n)) return 'lease';
  if (/receipt|ledger|rent|payment/.test(n)) return 'rent';
  if (/letter|email|text|message/.test(n)) return 'correspondence';
  return isImage ? 'photo' : 'other';
}

function tidy(text: string): { text: string; truncated: boolean } {
  const t = text.replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').replace(/[ \t]{2,}/g, ' ').trim();
  return t.length > MAX_CHARS ? { text: t.slice(0, MAX_CHARS), truncated: true } : { text: t, truncated: false };
}

/** Downscale to a JPEG data URL so a few photos fit in memory and in the PDF. */
async function imagePreview(file: File): Promise<string | undefined> {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, IMAGE_MAX_EDGE / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    const g = canvas.getContext('2d');
    if (!g) return undefined;
    g.fillStyle = '#fff';
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close();
    return canvas.toDataURL('image/jpeg', 0.82);
  } catch {
    return undefined; // e.g. HEIC, which browsers cannot decode
  }
}

async function pdfText(file: File): Promise<{ text: string; pages: number; read: number }> {
  const pdfjs = await import('pdfjs-dist');
  const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const read = Math.min(pdf.numPages, MAX_PDF_PAGES);
  const parts: string[] = [];
  for (let i = 1; i <= read; i++) {
    const page = await pdf.getPage(i);
    const tc = await page.getTextContent();
    let line = '';
    for (const item of tc.items) {
      if (!('str' in item)) continue;
      line += item.str + (item.hasEOL ? '\n' : ' ');
    }
    if (line.trim()) parts.push(read > 1 ? `[Page ${i}]\n${line.trim()}` : line.trim());
  }
  const pages = pdf.numPages;
  void pdf.cleanup();
  return { text: parts.join('\n\n'), pages, read };
}

async function docxText(file: File): Promise<string> {
  const mammoth = await import('mammoth/mammoth.browser');
  const out = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
  return out.value;
}

export async function ingestDocument(file: File): Promise<TenantDocument> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const isImage = file.type.startsWith('image/') || /^(jpe?g|png|gif|webp|bmp|heic|heif)$/.test(ext);
  const base: TenantDocument = {
    id: uid('doc'),
    name: file.name,
    mime: file.type || ext,
    size: file.size,
    kind: guessKind(file.name, isImage),
    content: '',
    contentSource: 'none',
    note: '',
    addedAt: new Date().toISOString(),
  };

  if (file.size > MAX_FILE_BYTES) {
    return { ...base, note: `File is larger than ${fileSize(MAX_FILE_BYTES)}, so it was listed but not read. Type a summary of what it shows.` };
  }

  try {
    if (isImage) {
      const dataUrl = await imagePreview(file);
      return { ...base, dataUrl, note: dataUrl ? 'Photo attached. Text in images is not read automatically: describe what it shows (room, condition, date taken).' : 'This image format cannot be previewed in the browser. Describe what it shows.' };
    }
    if (ext === 'pdf' || file.type === 'application/pdf') {
      const { text, pages, read } = await pdfText(file);
      const t = tidy(text);
      if (!t.text) return { ...base, pages, note: `No text layer found in ${pages} page(s): this looks like a scan. Type the key details (dates, amounts, names of parties).` };
      return { ...base, pages, content: t.text, contentSource: 'extracted', note: `Text extracted from ${read} of ${pages} page(s)${t.truncated ? ', truncated to the first 20,000 characters' : ''}. Check it against the original.` };
    }
    if (ext === 'docx') {
      const t = tidy(await docxText(file));
      return t.text ? { ...base, content: t.text, contentSource: 'extracted', note: `Text extracted from the Word document${t.truncated ? ', truncated to the first 20,000 characters' : ''}. Formatting and images are not included.` } : { ...base, note: 'No text found in this Word document. Type a summary.' };
    }
    if (/^(txt|md|csv|rtf)$/.test(ext) || file.type.startsWith('text/')) {
      const t = tidy(await file.text());
      return { ...base, content: t.text, contentSource: t.text ? 'extracted' : 'none', note: t.truncated ? 'Truncated to the first 20,000 characters.' : '' };
    }
    return { ...base, note: 'This file type cannot be read in the browser (legacy .doc and others). Type a summary of what it contains.' };
  } catch (err) {
    return { ...base, note: `Could not read this file (${err instanceof Error ? err.message : String(err)}). Type a summary of what it contains.` };
  }
}

/** Markdown appendix for the memo and the Markdown export. Images are referenced by name only. */
export function documentsMarkdown(docs: TenantDocument[] | undefined): string {
  if (!docs || docs.length === 0) return '';
  const out: string[] = ['', '## Tenant-provided documents', '_Supplied by the tenant and not independently verified. Unlike 311 records, these may be specific to the tenant’s own unit._', ''];
  docs.forEach((d, i) => {
    out.push(`### ${i + 1}. ${DOC_KINDS[d.kind]}: ${d.name}`);
    out.push(`- File: ${d.mime || 'unknown type'}, ${fileSize(d.size)}${d.pages ? `, ${d.pages} page(s)` : ''}`);
    out.push(`- Content source: ${d.contentSource === 'extracted' ? 'text extracted from the file' : d.contentSource === 'typed' ? 'described by the counselor' : d.contentSource === 'edited' ? 'extracted, then edited by the counselor' : 'no content recorded'}`);
    out.push('');
    out.push(d.content.trim() ? d.content.trim() : '_No content recorded for this document._');
    out.push('');
  });
  return out.join('\n');
}
