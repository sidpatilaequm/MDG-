import React, { useEffect, useRef, useState, useCallback } from 'react';
import axios from 'axios';

// pdfjs-dist (~1.3MB with its worker) is only needed once someone actually opens a PDF, so it's
// loaded on demand here rather than in this module's top-level imports — otherwise every page
// that ever renders AdminWorkflows would ship it in the main bundle whether or not it's used.
let pdfjsLibPromise = null;
const loadPdfjs = () => {
  if (!pdfjsLibPromise) {
    pdfjsLibPromise = Promise.all([
      import('pdfjs-dist'),
      import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
    ]).then(([pdfjsLib, workerUrlModule]) => {
      pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrlModule?.default;
      return pdfjsLib;
    }).catch(async (err) => {
      console.warn('Failed to load local pdfjs worker, falling back to CDN worker:', err);
      const pdfjsLib = await import('pdfjs-dist');
      pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.mjs`;
      return pdfjsLib;
    });
  }
  return pdfjsLibPromise;
};

// A view-only document preview: both images and PDF pages are decoded and painted onto a
// <canvas>, never handed to the browser as a real <img src>/<iframe src> file — so there's no
// native "Save image as" / PDF-viewer download-and-print toolbar for a reviewer to reach for.
// Right-click and the common save/print keyboard shortcuts are also blocked while it's open.
// This raises the bar for a casual save, not a determined one (a screenshot always works) — but
// that's the same ceiling every "view-only" document tool has; there's no such thing as fully
// undownloadable content once pixels reach a screen.
// `fetchUrl` (an authenticated GET this component performs itself) and `file` (an in-memory
// File/Blob the caller already has, e.g. a not-yet-uploaded selection -- rendered with no network
// request at all) are mutually exclusive; pass exactly one.
const SecureDocumentViewer = ({ show, fetchUrl, file, title, onClose }) => {
  const canvasRef = useRef(null);
  const objectUrlRef = useRef(null);
  const pdfDocRef = useRef(null);
  const renderTaskRef = useRef(null);
  const imgNaturalSizeRef = useRef(null);
  const imgElRef = useRef(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [kind, setKind] = useState(null); // 'pdf' | 'image'
  const [pageNum, setPageNum] = useState(1);
  const [numPages, setNumPages] = useState(1);
  const [scale, setScale] = useState(1);
  const [rotation, setRotation] = useState(0); // 0 | 90 | 180 | 270, clockwise

  const cleanup = useCallback(() => {
    if (renderTaskRef.current) {
      renderTaskRef.current.cancel();
      renderTaskRef.current = null;
    }
    if (pdfDocRef.current) {
      pdfDocRef.current.destroy();
      pdfDocRef.current = null;
    }
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    imgNaturalSizeRef.current = null;
    imgElRef.current = null;
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx && ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  }, []);

  const renderPdfPage = useCallback(async (num, atScale, atRotation) => {
    if (!pdfDocRef.current || !canvasRef.current) return;
    if (renderTaskRef.current) renderTaskRef.current.cancel();
    const page = await pdfDocRef.current.getPage(num);
    const viewport = page.getViewport({ scale: atScale, rotation: atRotation });
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    const task = page.render({ canvasContext: ctx, viewport });
    renderTaskRef.current = task;
    try {
      await task.promise;
    } catch (e) {
      if (e?.name !== 'RenderingCancelledException') throw e;
    }
  }, []);

  // Images have no native rotation concept like a PDF page's /Rotate, so this redraws the
  // already-loaded <img> into the canvas with a rotation transform -- swapping the canvas's own
  // width/height for a 90/270 turn so the rotated page isn't clipped.
  const renderImage = useCallback((atScale, atRotation) => {
    const img = imgElRef.current;
    const canvas = canvasRef.current;
    if (!img || !canvas) return;
    const { width: nw, height: nh } = imgNaturalSizeRef.current;
    const turned = atRotation === 90 || atRotation === 270;
    // The canvas's own pixel buffer (not just its CSS display size) has to swap dimensions too --
    // otherwise a 90/270 rotation draws outside the buffer and gets clipped.
    const bufW = turned ? nh : nw;
    const bufH = turned ? nw : nh;
    canvas.width = bufW;
    canvas.height = bufH;
    canvas.style.width = `${bufW * atScale}px`;
    canvas.style.height = `${bufH * atScale}px`;
    const ctx = canvas.getContext('2d');
    ctx.save();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((atRotation * Math.PI) / 180);
    ctx.drawImage(img, -nw / 2, -nh / 2);
    ctx.restore();
  }, []);

  useEffect(() => {
    if (!show || (!fetchUrl && !file)) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setPageNum(1);
    setScale(1);
    setRotation(0);

    const processBlob = async (blob, contentTypeHint) => {
      if (cancelled) return;
      const contentType = blob.type || contentTypeHint || '';
      const objectUrl = URL.createObjectURL(blob);
      objectUrlRef.current = objectUrl;

      if (contentType.includes('pdf')) {
        setKind('pdf');
        const [pdfjsLib, arrayBuffer] = await Promise.all([loadPdfjs(), blob.arrayBuffer()]);
        if (cancelled) return;
        let pdf;
        try {
          pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
        } catch (docErr) {
          if (String(docErr).includes('worker') || String(docErr).includes('dynamically imported module')) {
            console.warn('PDF worker failed, retrying with fallback CDN worker...', docErr);
            pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.mjs`;
            pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
          } else {
            throw docErr;
          }
        }
        if (cancelled) { pdf.destroy(); return; }
        pdfDocRef.current = pdf;
        setNumPages(pdf.numPages);
        await renderPdfPage(1, 1, 0);
      } else {
        setKind('image');
        const img = new Image();
        img.onload = () => {
          if (cancelled || !canvasRef.current) return;
          imgElRef.current = img;
          imgNaturalSizeRef.current = { width: img.naturalWidth, height: img.naturalHeight };
          renderImage(1, 0);
        };
        img.onerror = () => !cancelled && setError('Could not render this document.');
        img.src = objectUrl;
      }
    };

    const load = file
      ? processBlob(file, file.type)
      : (() => {
          const token = localStorage.getItem('auth_token');
          return axios
            .get(fetchUrl, { headers: { Authorization: `Bearer ${token}` }, responseType: 'blob' })
            .then((res) => processBlob(res.data, res.headers?.['content-type']));
        })();

    load
      .catch((e) => {
        console.error('SecureDocumentViewer failed to load', fetchUrl || file?.name, e);
        if (!cancelled) setError(`Could not load the document preview.${e?.message ? ` (${e.message})` : ''}`);
      })
      .finally(() => !cancelled && setLoading(false));

    return () => {
      cancelled = true;
      cleanup();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show, fetchUrl, file]);

  useEffect(() => {
    if (kind === 'pdf' && pdfDocRef.current) {
      renderPdfPage(pageNum, scale, rotation);
    } else if (kind === 'image' && imgElRef.current) {
      renderImage(scale, rotation);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageNum, scale, rotation, kind]);

  useEffect(() => {
    if (!show) return;
    const blockKeys = (e) => {
      const key = e.key?.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && (key === 's' || key === 'p')) {
        e.preventDefault();
        e.stopPropagation();
      }
      if (key === 'escape') onClose && onClose();
    };
    document.addEventListener('keydown', blockKeys, true);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', blockKeys, true);
      document.body.style.overflow = 'unset';
    };
  }, [show, onClose]);

  if (!show) return null;

  return (
    <div
      className="custom-modal-overlay"
      style={{ alignItems: 'stretch', padding: 0 }}
      onClick={onClose}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div
        style={{
          margin: 'auto',
          width: '94vw',
          height: '92vh',
          maxWidth: '1100px',
          background: '#20242c',
          borderRadius: 12,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          boxShadow: '0 20px 40px rgba(0,0,0,0.35)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '12px 18px',
            borderBottom: '1px solid rgba(255,255,255,0.1)',
            color: '#fff',
            flexShrink: 0,
          }}
        >
          <div style={{ fontWeight: 600, fontSize: 14 }}>
            {title || 'Document preview'}
            <span style={{ marginLeft: 10, fontSize: 11, opacity: 0.6, fontWeight: 400 }}>View only — cannot be downloaded</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {kind === 'pdf' && numPages > 1 && (
              <>
                <button
                  className="btn btn-sm btn-outline-light"
                  disabled={pageNum <= 1}
                  onClick={() => setPageNum((p) => Math.max(1, p - 1))}
                >
                  ‹
                </button>
                <span style={{ fontSize: 12 }}>{pageNum} / {numPages}</span>
                <button
                  className="btn btn-sm btn-outline-light"
                  disabled={pageNum >= numPages}
                  onClick={() => setPageNum((p) => Math.min(numPages, p + 1))}
                >
                  ›
                </button>
              </>
            )}
            <button className="btn btn-sm btn-outline-light" onClick={() => setScale((s) => Math.max(0.4, s - 0.2))}>−</button>
            <span style={{ fontSize: 12, width: 40, textAlign: 'center' }}>{Math.round(scale * 100)}%</span>
            <button className="btn btn-sm btn-outline-light" onClick={() => setScale((s) => Math.min(3, s + 0.2))}>+</button>
            {(kind === 'pdf' || kind === 'image') && (
              <button
                className="btn btn-sm btn-outline-light"
                title="Rotate"
                onClick={() => setRotation((r) => (r + 90) % 360)}
              >
                <i className="fas fa-rotate-right" aria-hidden="true" style={{ marginRight: 0 }}></i>
                <span className="visually-hidden">Rotate</span>
              </button>
            )}
            <button className="btn btn-sm btn-outline-light" onClick={onClose}>Close</button>
          </div>
        </div>

        <div
          style={{
            flex: 1,
            overflow: 'auto',
            display: 'flex',
            alignItems: kind === 'image' ? 'center' : 'flex-start',
            justifyContent: 'center',
            padding: 20,
            userSelect: 'none',
          }}
        >
          {loading && <div style={{ color: '#fff', alignSelf: 'center' }}>Loading document…</div>}
          {error && <div style={{ color: '#ff8a8a', alignSelf: 'center' }}>{error}</div>}
          <canvas
            ref={canvasRef}
            style={{ display: loading || error ? 'none' : 'block', boxShadow: '0 4px 20px rgba(0,0,0,0.4)', background: '#fff' }}
            onContextMenu={(e) => e.preventDefault()}
            draggable={false}
          />
        </div>
      </div>
    </div>
  );
};

export default SecureDocumentViewer;
