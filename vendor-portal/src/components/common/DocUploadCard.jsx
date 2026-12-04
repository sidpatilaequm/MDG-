import React, { useRef, useState } from 'react';
import './DocUploadCard.css';

const fmtSize = (bytes) => (bytes > 1048576 ? (bytes / 1048576).toFixed(1) + ' MB' : Math.max(Math.round(bytes / 1024), 1) + ' KB');

/**
 * Single-file drag-and-drop upload card -- visual pattern ported from the become-a-supplier
 * flow's DocCard.jsx, stripped of the OCR/field-extraction/verification machinery that doesn't
 * apply outside onboarding. Holds exactly one file at a time: with a file present (existing or
 * pending), the drop zone is replaced by a file row with View/Remove, so there's no way to attach
 * a second one without removing the first.
 *
 * existingFile: an already-uploaded file ({ id, filename }) -- Remove should actually delete it
 *   server-side (the caller's responsibility, via onRemoveExisting).
 * pendingFile: a locally-chosen File not yet uploaded (e.g. "uploads on save" flows) -- shown
 *   with a distinct pending style; Remove just drops it from local state (onRemovePending).
 * A slot is never asked to hold both at once by this component -- the caller decides which one
 * (if any) is current.
 */
const DocUploadCard = ({
  label, hint, accept = '.pdf', error,
  existingFile, pendingFile, square,
  onPick, onView, onRemoveExisting, onRemovePending,
}) => {
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef(null);
  const file = existingFile || pendingFile;
  const isPending = !existingFile && !!pendingFile;

  const handleDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    if (file) return; // slot occupied -- remove the current file first
    const f = e.dataTransfer.files?.[0];
    if (f) onPick(f);
  };

  const name = existingFile ? existingFile.filename : pendingFile?.name;
  const ext = name ? (name.split('.').pop() || 'file').toUpperCase().slice(0, 4) : '';

  return (
    <div
      className={'doc-upload' + (square ? ' square' : '') + (file ? ' has-file' : '') + (dragOver ? ' over' : '')}
      onDragEnter={(e) => { e.preventDefault(); if (!file) setDragOver(true); }}
      onDragOver={(e) => { e.preventDefault(); if (!file) setDragOver(true); }}
      onDragLeave={(e) => { e.preventDefault(); setDragOver(false); }}
      onDrop={handleDrop}
    >
      <div className="doc-upload-head">
        <div>
          <div className="doc-upload-label">{label}</div>
          {hint && <div className="doc-upload-hint">{hint}</div>}
        </div>
      </div>

      {!file && (
        <label className="doc-upload-drop" tabIndex={0}>
          <span>Choose a file, or drop it here</span>
          <input
            ref={inputRef}
            type="file"
            accept={accept}
            onChange={(e) => { const f = e.target.files?.[0]; if (f) onPick(f); e.target.value = ''; }}
          />
        </label>
      )}

      {file && (
        <div className={'doc-upload-row' + (isPending ? ' pending' : '')}>
          <div className="doc-upload-icon">{ext}</div>
          <div>
            {existingFile ? (
              <button type="button" className="btn btn-link btn-sm p-0 doc-upload-name" onClick={onView}>{name}</button>
            ) : (
              <div className="doc-upload-name">{name}</div>
            )}
            {pendingFile ? (
              <div className="doc-upload-pending-note">{fmtSize(pendingFile.size)} · will upload on save</div>
            ) : (
              <div className="doc-upload-meta">uploaded</div>
            )}
          </div>
          <div className="doc-upload-acts">
            <button
              type="button"
              className="btn btn-outline-danger btn-sm"
              onClick={existingFile ? onRemoveExisting : onRemovePending}
            >
              Remove
            </button>
          </div>
        </div>
      )}

      {error && <div className="doc-upload-error">{error}</div>}
    </div>
  );
};

export default DocUploadCard;
