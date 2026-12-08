import { useRef, useState } from 'react';
import { Badge, Icon, Info } from '../components/ui';
import { DOC_ACCEPT, DOC_KINDS, MAX_DOCS, fileSize } from '../lib/documents';
import { useCase } from '../state/CaseContext';
import type { DocKind } from '../types';

export function DocumentsPanel() {
  const c = useCase();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [notice, setNotice] = useState('');

  async function add(files: FileList | File[] | null) {
    const list = files ? Array.from(files) : [];
    if (!list.length) return;
    const room = MAX_DOCS - c.documents.length;
    if (room <= 0) {
      setNotice(`Limit of ${MAX_DOCS} documents per case reached.`);
      return;
    }
    setNotice(list.length > room ? `Only the first ${room} file(s) were added (limit ${MAX_DOCS} per case).` : '');
    setBusy(true);
    try {
      await c.addDocuments(list.slice(0, room));
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  return (
    <section className="glass" aria-labelledby="docs-h">
      <header>
        <h2 id="docs-h">
          Tenant documents
          <Info label="About tenant documents">
            Add court papers, the lease, rent receipts, landlord letters and photos of conditions: images, PDF, Word (.docx) and text files, up to 15 MB each. Text is extracted from PDFs and Word files where possible; for photos and scans, type what the document shows. Each document and its content is included in the brief and the PDF draft.
            <br />
            <br />
            Files are read in this browser and attached to the brief here. They are not sent to NYC Open Data or to the agent. Tenant documents are the tenant’s own evidence and are not independently verified.
          </Info>
        </h2>
        <span className="small muted num">
          {c.documents.length} of {MAX_DOCS}
        </span>
      </header>

      <div
        className={`dropzone ${over ? 'over' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          void add(e.dataTransfer.files);
        }}
      >
        <Icon name="upload" size={20} />
        <div>
          <b>Drop files here</b> or{' '}
          <button className="btn sm" onClick={() => inputRef.current?.click()} disabled={busy}>
            {busy ? 'Reading…' : 'Choose files'}
          </button>
        </div>
        <input ref={inputRef} type="file" multiple accept={DOC_ACCEPT} hidden onChange={(e) => void add(e.target.files)} aria-label="Upload tenant documents" />
      </div>

      {notice && (
        <div className="callout amber" role="alert" style={{ marginTop: 10 }}>
          <Icon name="info" />
          <div>{notice}</div>
        </div>
      )}

      {c.documents.length > 0 && (
        <div className="stack" style={{ marginTop: 12, gap: 10 }}>
          {c.documents.map((d, i) => (
            <article key={d.id} className="doc-card">
              {d.dataUrl ? <img src={d.dataUrl} alt={`Preview of ${d.name}`} className="doc-thumb" /> : <div className="doc-thumb doc-icon" aria-hidden="true"><Icon name="doc" size={26} /></div>}
              <div style={{ minWidth: 0 }}>
                <div className="row between">
                  <span style={{ fontWeight: 600, overflowWrap: 'anywhere' }}>
                    <span className="num muted">{i + 1}.</span> {d.name}
                  </span>
                  <button className="btn icon ghost" aria-label={`Remove ${d.name}`} onClick={() => c.removeDocument(d.id)}>
                    <Icon name="x" size={16} />
                  </button>
                </div>
                <div className="row small muted" style={{ gap: 6, margin: '2px 0 6px' }}>
                  <span className="num">{fileSize(d.size)}</span>
                  {d.pages ? <span className="num">· {d.pages} page(s)</span> : null}
                  <Badge tone={d.contentSource === 'none' ? 'amber' : 'sage'}>
                    {d.contentSource === 'extracted' ? 'Text extracted' : d.contentSource === 'edited' ? 'Extracted, edited' : d.contentSource === 'typed' ? 'Described by counselor' : 'Needs a description'}
                  </Badge>
                  {d.note && <Info label="About this file">{d.note}</Info>}
                </div>
                <label className="field">
                  <span>Type</span>
                  <select className="input" value={d.kind} onChange={(e) => c.updateDocument(d.id, { kind: e.target.value as DocKind })}>
                    {(Object.keys(DOC_KINDS) as DocKind[]).map((k) => (
                      <option key={k} value={k}>
                        {DOC_KINDS[k]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field" style={{ marginTop: 8 }}>
                  <span>Content for the brief</span>
                  <textarea
                    className="input"
                    rows={d.content ? 5 : 3}
                    value={d.content}
                    placeholder={d.dataUrl ? 'Describe what the photo shows: room, condition, date taken.' : 'Type the key details: dates, amounts, parties.'}
                    onChange={(e) => c.updateDocument(d.id, { content: e.target.value, contentSource: d.contentSource === 'extracted' || d.contentSource === 'edited' ? 'edited' : e.target.value.trim() ? 'typed' : 'none' })}
                  />
                </label>
              </div>
            </article>
          ))}
        </div>
      )}

    </section>
  );
}
