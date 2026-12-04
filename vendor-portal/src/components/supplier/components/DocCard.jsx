import React, { useRef, useState } from 'react';
import { fmtSize } from '../lib/utils';
import { isDocRequired, COMPANY_TYPES } from '../data';
import DocFieldInput from './DocField';
import SecureDocumentViewer from '../../common/SecureDocumentViewer';

// Ported from become-a-supplier/app/become-a-supplier/components/DocCard.tsx
const DocCard = ({ doc, file, fields, src, errors, crossChecks, onFile, onRemove, onFieldChange }) => {
  const [dragOver, setDragOver] = useState(false);
  const [showViewer, setShowViewer] = useState(false);
  const inputRef = useRef(null);
  const required = isDocRequired(doc, fields);

  // PAN/GSTIN and PAN/entity-type mismatches, surfaced right where the document was uploaded (not
  // just buried in the later "On file" cross-checks summary) -- this is what actually gates
  // submission (computeReadiness counts any 'no' cross-check as a blocking error), so it needs to
  // be visible at the point the vendor can still fix it.
  const gstMismatch = (crossChecks || []).find(([kind, text]) => kind === 'no' && text.toLowerCase().includes('gstin'));
  const entityMismatch = (crossChecks || []).find(([kind, text]) => kind === 'no' && text.toLowerCase().includes('entity type'));
  const mismatch = gstMismatch || entityMismatch;

  const status = file?.status;
  const cardClass = ['doc', status === 'read' ? 'read' : '', status === 'reading' ? 'reading' : '', dragOver ? 'over' : '']
    .filter(Boolean)
    .join(' ');
  const verified = status === 'read' && file?.verifyStatus === 'verified';

  const handleDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    const f = e.dataTransfer.files?.[0];
    if (f) onFile(f);
  };

  const ext = file ? (file.name.split('.').pop() || 'file').toUpperCase().slice(0, 4) : '';

  return (
    <div
      className={cardClass}
      onDragEnter={(e) => { e.preventDefault(); setDragOver(true); }}
      onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
      onDragLeave={(e) => { e.preventDefault(); setDragOver(false); }}
      onDrop={handleDrop}
      id={`doc_${doc.id}`}
    >
      <div className="dh">
        <div>
          <div className="dn">{doc.name}</div>
          <div className="dm">{doc.gives}</div>
        </div>
        <span className={'pill ' + (status === 'read' ? (mismatch ? 'p-red' : verified ? 'p-pine' : 'p-grey') : required ? 'p-red' : 'p-grey')}>
          {status === 'read' ? (mismatch ? 'Not matched' : verified ? 'Verified' : 'Uploaded') : required ? 'Needed' : 'If you have it'}
        </span>
      </div>

      {status === 'read' && mismatch && (
        <div className="fieldnote" style={{ color: 'var(--red, #c0392b)', fontWeight: 600 }}>
          Not matched — {mismatch[1]} Please re-check and re-upload the correct document before submitting.
        </div>
      )}

      {doc.id === 'udyam' && (
        <div style={{ marginBottom: 10 }}>
          <div className="sm" style={{ marginBottom: 4 }}>Are you registered as MSME / Udyam?</div>
          <div style={{ display: 'flex', gap: 12 }}>
            <label className="chk" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <input type="radio" name="isMsme" checked={fields.isMsme === 'yes'} onChange={() => onFieldChange('isMsme', 'yes')} />
              <span>Yes</span>
            </label>
            <label className="chk" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <input type="radio" name="isMsme" checked={fields.isMsme === 'no'} onChange={() => onFieldChange('isMsme', 'no')} />
              <span>No</span>
            </label>
          </div>
          {fields.isMsme === 'yes' && !file && (
            <div className="fieldnote" style={{ color: 'var(--red, #c0392b)' }}>
              Since you're MSME-registered, uploading your Udyam certificate is mandatory.
            </div>
          )}
        </div>
      )}

      {doc.id === 'pan' && (
        <div style={{ marginBottom: 10 }}>
          <label className="sm" style={{ display: 'block', marginBottom: 4 }} htmlFor="companyType">Entity type</label>
          <select
            id="companyType"
            value={fields.companyType || ''}
            onChange={(e) => onFieldChange('companyType', e.target.value)}
          >
            <option value="">Select…</option>
            {COMPANY_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
      )}

      {doc.templateUrl && (
        <a className="btn ghost sm" href={doc.templateUrl} download style={{ marginBottom: 8, display: 'inline-block' }}>
          {doc.templateLabel || 'Download template'}
        </a>
      )}

      {!file && (
        <label className="drop" tabIndex={0}>
          <span>Choose a file, or drop it here</span>
          <input
            ref={inputRef}
            type="file"
            accept=".pdf,.jpg,.jpeg,.png"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ''; }}
          />
        </label>
      )}

      {file && status === 'reading' && (
        <div className="filerow">
          <span className="spin" />
          <span className="sm">Reading {file.name}…</span>
        </div>
      )}

      {file && status === 'read' && (
        <div className="filerow">
          <div className="fi">{ext}</div>
          <div>
            <div className="fn">{file.name}</div>
            <div className="fm">{fmtSize(file.size)} · uploaded {file.at}</div>
          </div>
          <div className="acts">
            <button className="btn ghost sm" type="button" onClick={() => file.url && setShowViewer(true)}>View</button>
            <button className="btn ghost sm" type="button" onClick={() => inputRef.current?.click()}>Replace</button>
            <button className="btn ghost sm" type="button" onClick={onRemove}>Remove</button>
          </div>
          <input
            ref={inputRef}
            type="file"
            className="hide"
            accept=".pdf,.jpg,.jpeg,.png"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ''; }}
          />
        </div>
      )}

      {status === 'read' && doc.fields.length === 0 && (
        <div className="fieldnote">Received — thanks for uploading your signed copy.</div>
      )}

      {status === 'read' && doc.fields.length > 0 && (
        <div>
          <div className="grid g2">
            {doc.fields.map((f) => (
              <DocFieldInput
                key={f.k}
                field={f}
                value={fields[f.k] || ''}
                source={src[f.k]}
                error={errors[f.k]}
                onChange={(v) => onFieldChange(f.k, v)}
              />
            ))}
          </div>
          {doc.verifyKind ? (
            <div className="fieldnote">
              {file?.verifyStatus === 'checking' && (<><span className="spin" /> Checking against the official record…</>)}
              {file?.verifyStatus === 'verified' && (
                <>
                  <span className="pill p-pine">Verified — {file.verifyMessage}</span>
                  {!!file.verifyDetails?.length && (
                    <div className="grid g2" style={{ marginTop: 8 }}>
                      {file.verifyDetails.map((d) => (
                        <div key={d.label}>
                          <div className="sm" style={{ fontWeight: 600 }}>{d.label}</div>
                          <div className="sm">{d.value || '—'}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
              {file?.verifyStatus === 'error' && <span className="pill p-red">Could not verify — {file.verifyMessage}</span>}
              {!file?.verifyStatus && 'Read automatically — if this doesn\'t match the document, click Replace above to re-upload.'}
            </div>
          ) : (
            <div className="fieldnote">Read automatically — if this doesn't match the document, click Replace above to re-upload.</div>
          )}
        </div>
      )}

      <SecureDocumentViewer
        show={showViewer}
        fetchUrl={file?.url}
        title={doc.name}
        onClose={() => setShowViewer(false)}
      />
    </div>
  );
};

export default DocCard;
