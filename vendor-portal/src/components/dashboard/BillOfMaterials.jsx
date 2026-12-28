import React, { useEffect, useRef, useState } from 'react';

const DETAILS = [
  'drawing_number',
  'drawing_name',
  'revision',
  'product_name',
  'product_description',
  'document_type',
  'unit_system',
];

const ITEM_COLS = [
  ['part_number', 'Part No'],
  ['product', 'Product'],
  ['item_description', 'Item description'],
  ['product_description', 'Product description'],
  ['mfg_part_number', 'Mfg part no'],
  ['manufacturer', 'Manufacturer'],
  ['website', 'Website'],
  ['quantity', 'Qty'],
  ['uom', 'UOM'],
];

const WIRE_COLS = [
  ['wire_number', 'Wire no'],
  ['wire_size', 'Size'],
  ['iso_mm2', 'ISO mm²'],
  ['gauge_awg', 'AWG'],
  ['diameter_mm', 'Dia mm'],
  ['colour_code', 'Colour code'],
  ['colour', 'Colour'],
  ['wire_type', 'Wire type'],
  ['shielded', 'Shielded'],
  ['length_mm', 'Length mm'],
  ['from_connection', 'From'],
  ['from_cavity', 'Cavity'],
  ['to_connection', 'To'],
  ['to_cavity', 'Cavity'],
  ['remarks', 'Remarks'],
];

const SUMMARY_COLS = [
  ['wire_type', 'Wire type'],
  ['iso_mm2', 'ISO mm²'],
  ['gauge_awg', 'AWG'],
  ['colour_code', 'Colour code'],
  ['colour', 'Colour'],
  ['shielded', 'Shielded'],
  ['wire_numbers', 'Wire nos'],
  ['wire_count', 'Count'],
  ['total_length_mm', 'Total mm'],
  ['total_length_m', 'Total m'],
  ['uom', 'UOM'],
];

const PIN_COLS = [
  ['from_connector', 'From connector'],
  ['from_pin', 'From pin'],
  ['to_connector', 'To connector'],
  ['to_pin', 'To pin'],
  ['signal_name', 'Signal / ferrule name'],
  ['wire_size', 'Size'],
  ['colour', 'Colour'],
  ['length_mm', 'Length mm'],
];

const NUMERIC = new Set(['quantity', 'iso_mm2', 'gauge_awg', 'diameter_mm', 'length_mm']);

const labelOf = (k) => k.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
const showVal = (v) =>
  v === null || v === undefined ? '' : Array.isArray(v) ? v.join(', ') : v === true ? 'Yes' : v === false ? 'No' : String(v);
const readVal = (key, text) => {
  const trimmed = String(text ?? '').trim();
  if (trimmed === '') return null;
  if (key === 'shielded') return /^(y|yes|true|1)$/i.test(trimmed);
  if (NUMERIC.has(key)) {
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : null;
  }
  return trimmed;
};

const blankItem = () => ({
  level: 1,
  parent_part_number: null,
  part_number: null,
  product: null,
  product_description: null,
  item_description: 'New item',
  mfg_part_number: null,
  manufacturer: null,
  website: null,
  quantity: 1,
  uom: 'Nos',
  confidence_level: 'confirmed',
  children: [],
});

async function apiFetch(path, options = {}) {
  const token = localStorage.getItem('auth_token');
  const headers = new Headers(options.headers || {});
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const res = await fetch(path, { ...options, headers });
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const body = await res.json();
      detail = body.detail || detail;
    } catch {
      // ignore non-JSON error body
    }
    throw new Error(typeof detail === 'string' ? detail : JSON.stringify(detail));
  }
  return res;
}

export default function BillOfMaterials({ onBack }) {
  const [bom, setBom] = useState(null);
  const [tab, setTab] = useState('products');
  const [mode, setMode] = useState('auto');
  const [busyText, setBusyText] = useState('');
  const [onlyFlagged, setOnlyFlagged] = useState(false);
  const [savedNames, setSavedNames] = useState([]);
  const [selectedSaved, setSelectedSaved] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);
  const fileRef = useRef(null);

  const loadSavedList = async () => {
    try {
      const names = await (await apiFetch('/api/bom/boms')).json();
      setSavedNames(Array.isArray(names) ? names : []);
    } catch {
      setSavedNames([]);
    }
  };

  useEffect(() => {
    loadSavedList();
  }, []);

  const runAction = async (text, fn) => {
    setBusyText(text);
    try {
      await fn();
    } catch (err) {
      alert(err.message || 'Request failed.');
    } finally {
      setBusyText('');
    }
  };

  const handleExtract = () => {
    if (!selectedFile) {
      alert('Choose a file first.');
      return;
    }
    const form = new FormData();
    form.append('file', selectedFile);
    runAction('Extracting… this can take a minute or two', async () => {
      const data = await (await apiFetch(`/api/bom/extract?mode=${mode}`, { method: 'POST', body: form })).json();
      setBom(data);
      setTab('products');
    });
  };

  const recalculate = (nextBom = bom) => {
    if (!nextBom) return;
    runAction('Recalculating…', async () => {
      const data = await (
        await apiFetch('/api/bom/validate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(nextBom),
        })
      ).json();
      setBom(data);
    });
  };

  const handleRecheck = () => {
    if (!selectedFile) {
      alert('Choose the original drawing file first; the recheck reads it again.');
      return;
    }
    const form = new FormData();
    form.append('file', selectedFile);
    form.append('bom', JSON.stringify(bom));
    runAction('Rechecking flagged rows…', async () => {
      const data = await (await apiFetch('/api/bom/recheck', { method: 'POST', body: form })).json();
      setBom(data);
    });
  };

  const handleSave = () => {
    const name = bom?.drawing_details?.drawing_number || prompt('Name for this BOM?');
    if (!name) return;
    runAction('Saving…', async () => {
      const data = await (
        await apiFetch(`/api/bom/boms/${encodeURIComponent(name)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(bom),
        })
      ).json();
      setBom(data);
      await loadSavedList();
    });
  };

  const handleExport = () => {
    runAction('Exporting…', async () => {
      const res = await apiFetch('/api/bom/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bom),
      });
      const cd = res.headers.get('Content-Disposition') || '';
      const match = cd.match(/filename="(.+?)"/);
      const url = URL.createObjectURL(await res.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = match ? match[1] : 'BOM.xlsx';
      link.click();
      URL.revokeObjectURL(url);
    });
  };

  const handleOpenSaved = (name) => {
    setSelectedSaved('');
    if (!name) return;
    runAction('Loading…', async () => {
      const data = await (await apiFetch(`/api/bom/boms/${encodeURIComponent(name)}`)).json();
      setBom(data);
      setTab('products');
    });
  };

  const cloneBom = () => JSON.parse(JSON.stringify(bom));

  const threshold = (bom?.confidence || {}).review_threshold || 80;
  const isFlagged = (row) => row.confidence !== null && row.confidence !== undefined && row.confidence < threshold;
  const band = (score) => (score >= threshold ? 'bg-success-subtle text-success' : score >= 60 ? 'bg-warning-subtle text-warning' : 'bg-danger-subtle text-danger');
  const barColor = (score) => (score >= threshold ? '#3a8a55' : score >= 60 ? '#d9a400' : '#c0392b');

  const updateDetail = (key, val) => {
    const next = cloneBom();
    next.drawing_details[key] = readVal(key, val);
    setBom(next);
  };

  const mutateItems = (mutator, andRecalc = false) => {
    const next = cloneBom();
    mutator(next.items);
    if (andRecalc) {
      recalculate(next);
    } else {
      setBom(next);
    }
  };

  const mutateWires = (mutator, andRecalc = false) => {
    const next = cloneBom();
    mutator(next.wiring.wires);
    if (andRecalc) {
      recalculate(next);
    } else {
      setBom(next);
    }
  };

  const mutateSpecs = (mutator) => {
    const next = cloneBom();
    if (!next.engineering) next.engineering = { specifications: [], requirements: [] };
    mutator(next.engineering.specifications);
    setBom(next);
  };

  const getPathItem = (rootItems, path) => {
    let list = rootItems;
    for (let i = 0; i < path.length - 1; i++) {
      list = list[path[i]].children;
    }
    return { list, idx: path[path.length - 1], item: list[path[path.length - 1]] };
  };

  const flattenTree = (items = [], path = [], depth = 1, out = []) => {
    items.forEach((item, idx) => {
      const p = [...path, idx];
      if (!onlyFlagged || isFlagged(item)) {
        out.push({ item, path: p, depth });
      }
      if (item.children && item.children.length > 0) {
        flattenTree(item.children, p, depth + 1, out);
      }
    });
    return out;
  };

  const conf = bom?.confidence || {};
  const messages = bom
    ? [
        ...(bom.validation_errors || []).map((m) => ({ type: 'e', text: m })),
        ...(bom.warnings || []).map((m) => ({ type: 'w', text: m })),
      ]
    : [];

  return (
    <div className="container-fluid p-0" style={{ backgroundColor: '#f4f6f8', minHeight: '100vh' }}>
      {/* Top Bar */}
      <div
        className="d-flex align-items-center flex-wrap gap-2 px-4 py-3 text-white"
        style={{ backgroundColor: '#1f3a5f' }}
      >
        <button
          type="button"
          className="btn btn-sm btn-outline-light"
          onClick={onBack}
        >
          ← Back
        </button>
        <h5 className="mb-0 fw-semibold me-auto ms-2">BOM Extraction</h5>

        {busyText && <span className="small text-warning fw-medium me-2">{busyText}</span>}

        <select
          className="form-select form-select-sm w-auto"
          value={mode}
          disabled={!!busyText}
          onChange={(e) => setMode(e.target.value)}
          title="Detail level"
        >
          <option value="auto">Detail: auto</option>
          <option value="standard">Detail: standard</option>
          <option value="high">Detail: high</option>
        </select>

        <input
          ref={fileRef}
          type="file"
          className="form-control form-control-sm w-auto bg-white"
          accept=".pdf,.png,.jpg,.jpeg,.tif,.tiff,.bmp,.webp"
          disabled={!!busyText}
          onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
        />

        <button
          type="button"
          className="btn btn-sm btn-light fw-semibold"
          style={{ color: '#1f3a5f' }}
          disabled={!!busyText}
          onClick={handleExtract}
        >
          Extract
        </button>

        <select
          className="form-select form-select-sm w-auto"
          value={selectedSaved}
          disabled={!!busyText}
          onChange={(e) => handleOpenSaved(e.target.value)}
        >
          <option value="">Open saved…</option>
          {savedNames.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </div>

      {/* Main Content */}
      <div className="p-3 p-md-4" style={{ maxWidth: 1500, margin: '0 auto' }}>
        {!bom ? (
          <div className="bg-white border rounded-2 p-3 text-muted">
            Choose a drawing or document (PDF or image) and press <strong>Extract</strong>.
          </div>
        ) : (
          <>
            {/* Drawing Details & Controls */}
            <div className="bg-white border rounded-2 p-3 mb-3">
              <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
                <strong>Drawing details</strong>
                <span
                  className={`badge rounded-pill ${
                    bom.extraction_status === 'completed' ? 'bg-success-subtle text-success' : 'bg-warning-subtle text-warning'
                  }`}
                >
                  {bom.extraction_status}
                </span>
                <span className="text-muted small">{bom.bom_structure}</span>

                {conf.overall !== null && conf.overall !== undefined && (
                  <div className="d-flex align-items-center gap-2 small text-muted ms-2">
                    <span>Confidence</span>
                    <div style={{ width: 110, height: 8, background: '#e9edf1', borderRadius: 4, overflow: 'hidden' }}>
                      <div style={{ width: `${conf.overall}%`, height: '100%', background: barColor(conf.overall) }} />
                    </div>
                    <strong className="text-dark">{conf.overall}%</strong>
                    <span>
                      products {conf.products ?? '–'}%, wiring {conf.wiring ?? '–'}%, {conf.needs_review} of {conf.total_rows} rows to review
                    </span>
                  </div>
                )}

                <div className="ms-auto d-flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-secondary"
                    disabled={!conf.needs_review || !!busyText}
                    onClick={handleRecheck}
                    title="Re-read the flagged rows from the chosen file"
                  >
                    Recheck flagged
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-secondary"
                    disabled={!!busyText}
                    onClick={() => recalculate()}
                  >
                    Recalculate
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-secondary"
                    disabled={!!busyText}
                    onClick={handleSave}
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-success"
                    disabled={!!busyText}
                    onClick={handleExport}
                  >
                    Export to Excel
                  </button>
                </div>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
                  gap: 10,
                }}
              >
                {DETAILS.map((key) => (
                  <div key={key}>
                    <label className="form-label mb-1 text-muted" style={{ fontSize: 12 }}>
                      {labelOf(key)}
                    </label>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      value={showVal(bom.drawing_details?.[key])}
                      onChange={(e) => updateDetail(key, e.target.value)}
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* Warnings & Validation Errors */}
            {messages.length > 0 && (
              <div className="bg-white border rounded-2 p-3 mb-3">
                <ul className="mb-0 ps-3 small">
                  {messages.map((m, idx) => (
                    <li key={idx} style={{ color: m.type === 'e' ? '#a32020' : '#8a5a00' }}>
                      {m.text}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Tabs */}
            <ul className="nav nav-tabs">
              {[
                ['products', 'Products'],
                ['wires', 'Wires'],
                ['pins', 'Pin to pin'],
                ['summary', 'Wire summary'],
                ['connections', 'Connections'],
                ['specs', 'Specifications'],
                ['json', 'JSON'],
              ].map(([id, text]) => (
                <li className="nav-item" key={id}>
                  <button
                    type="button"
                    className={`nav-link ${tab === id ? 'active fw-semibold' : 'text-muted'}`}
                    onClick={() => setTab(id)}
                  >
                    {text}
                  </button>
                </li>
              ))}
            </ul>

            <div className="bg-white border border-top-0 rounded-bottom p-3">
              {/* PRODUCTS TAB */}
              {tab === 'products' && (
                <>
                  <div className="d-flex flex-wrap align-items-center gap-3 mb-2">
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-primary"
                      onClick={() => mutateItems((items) => items.push(blankItem()))}
                    >
                      Add top-level item
                    </button>
                    <label className="d-flex align-items-center gap-1 small mb-0">
                      <input
                        type="checkbox"
                        checked={onlyFlagged}
                        onChange={(e) => setOnlyFlagged(e.target.checked)}
                      />
                      Only rows to review
                    </label>
                    <span className="text-muted small">Levels and parent part numbers are set on Recalculate.</span>
                  </div>
                  <div className="table-responsive" style={{ maxHeight: '60vh' }}>
                    <table className="table table-sm table-bordered align-middle mb-0" style={{ fontSize: 13 }}>
                      <thead className="table-light sticky-top">
                        <tr>
                          <th>Level</th>
                          <th>Confidence</th>
                          {ITEM_COLS.map(([, h]) => (
                            <th key={h}>{h}</th>
                          ))}
                          <th>Review note</th>
                          <th></th>
                        </tr>
                      </thead>
                      <tbody>
                        {flattenTree(bom.items).map(({ item, path, depth }) => {
                          const known = item.confidence !== null && item.confidence !== undefined;
                          return (
                            <tr
                              key={path.join('.')}
                              style={isFlagged(item) ? { boxShadow: 'inset 3px 0 0 #d9a400' } : undefined}
                            >
                              <td className="text-muted px-2">{depth}</td>
                              <td className="px-2">
                                <span
                                  className={`badge rounded-pill ${known ? band(item.confidence) : 'bg-light text-muted'}`}
                                  title={item.confidence_note || item.confidence_level || ''}
                                >
                                  {known ? `${item.confidence}%` : '–'}
                                </span>
                              </td>
                              {ITEM_COLS.map(([key], cIdx) => (
                                <td key={key} className="p-1">
                                  <input
                                    type="text"
                                    className="form-control form-control-sm border-0"
                                    style={{
                                      minWidth: 90,
                                      paddingLeft: cIdx === 2 ? 6 + (depth - 1) * 16 : undefined,
                                    }}
                                    value={showVal(item[key])}
                                    onChange={(e) => {
                                      const v = readVal(key, e.target.value);
                                      mutateItems((root) => {
                                        const { item: target } = getPathItem(root, path);
                                        target[key] = v;
                                        target.confidence_level = 'confirmed';
                                      });
                                    }}
                                  />
                                </td>
                              ))}
                              <td className="text-muted small" style={{ minWidth: 180 }}>
                                {item.confidence_note || ''}
                              </td>
                              <td className="text-nowrap px-1">
                                <button
                                  type="button"
                                  className="btn btn-sm btn-outline-secondary py-0 px-1 me-1"
                                  title="Mark as checked"
                                  onClick={() =>
                                    mutateItems((root) => {
                                      const { item: target } = getPathItem(root, path);
                                      target.confidence_level = 'confirmed';
                                      target.confidence_note = null;
                                    }, true)
                                  }
                                >
                                  ✓
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-sm btn-outline-secondary py-0 px-1 me-1"
                                  title="Add child"
                                  onClick={() =>
                                    mutateItems((root) => {
                                      const { item: target } = getPathItem(root, path);
                                      target.children.push(blankItem());
                                    })
                                  }
                                >
                                  +
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-sm btn-outline-danger py-0 px-1"
                                  title="Delete"
                                  onClick={() =>
                                    mutateItems((root) => {
                                      const { list, idx } = getPathItem(root, path);
                                      list.splice(idx, 1);
                                    })
                                  }
                                >
                                  ×
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}

              {/* WIRES TAB */}
              {tab === 'wires' && (
                <>
                  <div className="d-flex flex-wrap align-items-center gap-3 mb-2">
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-primary"
                      onClick={() =>
                        mutateWires((wires) =>
                          wires.push({ wire_number: '', shielded: false, length_segments_mm: [], confidence_level: 'confirmed' })
                        )
                      }
                    >
                      Add wire
                    </button>
                    <label className="d-flex align-items-center gap-1 small mb-0">
                      <input
                        type="checkbox"
                        checked={onlyFlagged}
                        onChange={(e) => setOnlyFlagged(e.target.checked)}
                      />
                      Only rows to review
                    </label>
                    <span className="text-muted small">
                      {(bom.wiring?.wires || []).length} wires. Standard: {bom.wiring?.wire_standard || 'not stated'}
                    </span>
                  </div>
                  <div className="table-responsive" style={{ maxHeight: '60vh' }}>
                    <table className="table table-sm table-bordered align-middle mb-0" style={{ fontSize: 13 }}>
                      <thead className="table-light sticky-top">
                        <tr>
                          <th>Confidence</th>
                          {WIRE_COLS.map(([, h]) => (
                            <th key={h}>{h}</th>
                          ))}
                          <th>Review note</th>
                          <th></th>
                        </tr>
                      </thead>
                      <tbody>
                        {(bom.wiring?.wires || []).map((wire, idx) => {
                          if (onlyFlagged && !isFlagged(wire)) return null;
                          const known = wire.confidence !== null && wire.confidence !== undefined;
                          return (
                            <tr
                              key={idx}
                              style={isFlagged(wire) ? { boxShadow: 'inset 3px 0 0 #d9a400' } : undefined}
                            >
                              <td className="px-2">
                                <span
                                  className={`badge rounded-pill ${known ? band(wire.confidence) : 'bg-light text-muted'}`}
                                  title={wire.confidence_note || wire.confidence_level || ''}
                                >
                                  {known ? `${wire.confidence}%` : '–'}
                                </span>
                              </td>
                              {WIRE_COLS.map(([key]) => (
                                <td key={key} className="p-1">
                                  <input
                                    type="text"
                                    className="form-control form-control-sm border-0"
                                    style={{ minWidth: 75 }}
                                    value={showVal(wire[key])}
                                    onChange={(e) => {
                                      const v = readVal(key, e.target.value);
                                      mutateWires((wires) => {
                                        wires[idx][key] = v;
                                        wires[idx].confidence_level = 'confirmed';
                                        if (key === 'length_mm') wires[idx].length_segments_mm = [];
                                      });
                                    }}
                                  />
                                </td>
                              ))}
                              <td className="text-muted small" style={{ minWidth: 180 }}>
                                {wire.confidence_note || ''}
                              </td>
                              <td className="text-nowrap px-1">
                                <button
                                  type="button"
                                  className="btn btn-sm btn-outline-secondary py-0 px-1 me-1"
                                  title="Mark as checked"
                                  onClick={() =>
                                    mutateWires((wires) => {
                                      wires[idx].confidence_level = 'confirmed';
                                      wires[idx].confidence_note = null;
                                    }, true)
                                  }
                                >
                                  ✓
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-sm btn-outline-danger py-0 px-1"
                                  title="Delete"
                                  onClick={() => mutateWires((wires) => wires.splice(idx, 1))}
                                >
                                  ×
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}

              {/* PIN TO PIN TAB */}
              {tab === 'pins' && (
                <>
                  <div className="text-muted small mb-2">
                    {(bom.wiring?.pin_to_pin || []).length} connections, in the order of the drawing. Edit them on the Wires tab, then Recalculate.
                  </div>
                  <div className="table-responsive" style={{ maxHeight: '60vh' }}>
                    <table className="table table-sm table-bordered align-middle mb-0" style={{ fontSize: 13 }}>
                      <thead className="table-light sticky-top">
                        <tr>
                          {PIN_COLS.map(([, h]) => (
                            <th key={h}>{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {(bom.wiring?.pin_to_pin || []).map((row, idx) => (
                          <tr key={idx}>
                            {PIN_COLS.map(([key]) => (
                              <td
                                key={key}
                                className={`px-2 ${key.endsWith('_pin') ? 'fw-semibold text-center' : 'text-muted'}`}
                              >
                                {showVal(row[key])}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}

              {/* WIRE SUMMARY TAB */}
              {tab === 'summary' && (
                <>
                  <div className="text-muted small mb-2">Totals per wire type. Updated on Recalculate.</div>
                  <div className="table-responsive" style={{ maxHeight: '60vh' }}>
                    <table className="table table-sm table-bordered align-middle mb-0" style={{ fontSize: 13 }}>
                      <thead className="table-light sticky-top">
                        <tr>
                          {SUMMARY_COLS.map(([, h]) => (
                            <th key={h}>{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {(bom.wiring?.wire_summary || []).map((row, idx) => (
                          <tr key={idx}>
                            {SUMMARY_COLS.map(([key]) => (
                              <td key={key} className="text-muted px-2">
                                {showVal(row[key])}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}

              {/* CONNECTIONS TAB */}
              {tab === 'connections' && (
                <div className="table-responsive" style={{ maxHeight: '60vh' }}>
                  <table className="table table-sm table-bordered align-middle mb-0" style={{ fontSize: 13 }}>
                    <thead className="table-light sticky-top">
                      <tr>
                        <th>Connection</th>
                        <th>Type</th>
                        <th>Wires</th>
                        <th>Wire no (cavity)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(bom.wiring?.connections || []).map((pt, idx) => (
                        <tr key={idx}>
                          <td className="text-muted px-2">{pt.name}</td>
                          <td className="text-muted px-2">{pt.type}</td>
                          <td className="text-muted px-2">{pt.wire_count}</td>
                          <td className="text-muted px-2">
                            {(pt.wires || []).map((w) => (w.cavity ? `${w.wire_number} (${w.cavity})` : w.wire_number)).join(', ')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* SPECIFICATIONS TAB */}
              {tab === 'specs' && (
                <>
                  <div className="mb-2">
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-primary"
                      onClick={() => mutateSpecs((specs) => specs.push({ name: '', value: '' }))}
                    >
                      Add specification
                    </button>
                  </div>
                  <div className="table-responsive mb-3">
                    <table className="table table-sm table-bordered align-middle mb-0" style={{ fontSize: 13 }}>
                      <thead className="table-light">
                        <tr>
                          <th>Specification</th>
                          <th>Value</th>
                          <th></th>
                        </tr>
                      </thead>
                      <tbody>
                        {(bom.engineering?.specifications || []).map((spec, idx) => (
                          <tr key={idx}>
                            <td className="p-1">
                              <input
                                type="text"
                                className="form-control form-control-sm border-0"
                                value={showVal(spec.name)}
                                onChange={(e) => mutateSpecs((specs) => { specs[idx].name = e.target.value; })}
                              />
                            </td>
                            <td className="p-1">
                              <input
                                type="text"
                                className="form-control form-control-sm border-0"
                                value={showVal(spec.value)}
                                onChange={(e) => mutateSpecs((specs) => { specs[idx].value = e.target.value; })}
                              />
                            </td>
                            <td className="px-1">
                              <button
                                type="button"
                                className="btn btn-sm btn-outline-danger py-0 px-1"
                                onClick={() => mutateSpecs((specs) => specs.splice(idx, 1))}
                              >
                                ×
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <h6 className="fw-semibold">General requirements</h6>
                  {(bom.engineering?.requirements || []).length > 0 ? (
                    <table className="table table-sm table-bordered mb-0" style={{ fontSize: 13 }}>
                      <thead className="table-light">
                        <tr>
                          <th style={{ width: 50 }}>No</th>
                          <th>Requirement</th>
                        </tr>
                      </thead>
                      <tbody>
                        {bom.engineering.requirements.map((text, idx) => (
                          <tr key={idx}>
                            <td className="text-muted px-2">{idx + 1}</td>
                            <td className="text-muted px-2">{text}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <p className="text-muted small mb-0">None on this drawing.</p>
                  )}
                </>
              )}

              {/* JSON TAB */}
              {tab === 'json' && (
                <>
                  <div className="mb-2">
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-secondary"
                      onClick={() => navigator.clipboard.writeText(JSON.stringify(bom, null, 2))}
                    >
                      Copy
                    </button>
                  </div>
                  <pre className="small bg-light p-3 rounded border mb-0" style={{ maxHeight: '60vh', overflow: 'auto' }}>
                    {JSON.stringify(bom, null, 2)}
                  </pre>
                </>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
