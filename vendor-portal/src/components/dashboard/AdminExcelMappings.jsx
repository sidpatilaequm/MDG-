import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import Button from '../common/Button';
import PlatformCredentialsPanel from '../common/PlatformCredentialsPanel';

// Admin screen: for each report type, define which Excel column feeds which column of the real
// table(s). Talks to backend_java's /api/admin/excel-mappings/*. The 5 SAP report excels (Vendor
// Payments, Vendor Returns, Credit Notes, Invoices, Vendor Stock) are import-only for now — saving
// a mapping there does not import data or start any folder-watching yet. ASN's mapping backs a
// real, working export ("Export to Excel" on the ASN list screen, and the "Download export"
// button below) — same mapping mechanism, reverse direction.

const REPORT_TYPES = [
  { value: 'VENDOR_PAYMENTS', label: 'Vendor Payments', table: 'vendor_payments' },
  { value: 'VENDOR_RETURNS', label: 'Vendor Returns', table: 'vendor_returns' },
  { value: 'CREDIT_NOTES', label: 'Credit Notes', table: 'vendor_credit_notes' },
  { value: 'INVOICES', label: 'Invoices', table: 'vendor_invoice' },
  { value: 'VENDOR_STOCK', label: 'Vendor Stock', table: 'current_stock' },
  { value: 'MATERIALS', label: 'Materials', table: 'material' },
  { value: 'ASN', label: 'Advance Shipment Notice (ASN)', table: 'asns' },
];

// Purchase Orders sits in the same tab bar as the report types above, but it's a genuinely
// different backend system underneath (FolderitSyncConfig + /api/admin/folderit/*, scans the
// whole FolderIt tree for any "01 Initial" folder) -- not the per-report-type, single-folder,
// column-mapping-driven sync the others use (MasterPurchaseOrderService reads fixed column
// positions, not a configurable mapping). One list, one panel area below it; the panel itself
// honestly differs for this one instead of faking column-mapping controls that wouldn't do
// anything.
const PO_SYNC_VALUE = 'PURCHASE_ORDERS';

// The credentials FolderIt document storage actually uses (client ID/secret, account UID) —
// merged onto this screen since, from an admin's point of view, "how we talk to FolderIt" is one
// thing, not two separate menu entries to figure out between. Previously its own "FolderIT
// Integration" screen; PlatformCredentialsPanel itself is unchanged, just shared from
// ../common/ now instead of living only in AdminLauncher.jsx.
const CREDENTIALS_VALUE = 'CREDENTIALS';

const NOT_MAPPED = '';

const AdminExcelMappings = () => {
  const authHeaders = () => ({ Authorization: `Bearer ${localStorage.getItem('auth_token')}` });

  const [selected, setSelected] = useState(REPORT_TYPES[0].value);
  const [statusByType, setStatusByType] = useState({}); // value -> { configured, updatedAt }

  const [targetColumns, setTargetColumns] = useState([]);
  const [sheetName, setSheetName] = useState('');
  const [headerRow, setHeaderRow] = useState(5);
  const [excelHeaders, setExcelHeaders] = useState([]); // headers seen from the last inspected file
  const [availableSheets, setAvailableSheets] = useState([]);
  const [columnMap, setColumnMap] = useState({}); // dbColumn -> excelColumn

  const [file, setFile] = useState(null);
  const [inspecting, setInspecting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [alert, setAlert] = useState(null);

  const [folderSyncByType, setFolderSyncByType] = useState({}); // reportType -> status
  const [runningNow, setRunningNow] = useState(false);

  // PO Auto-Sync -- a genuinely separate backend system from the report-folder-sync above
  // (FolderitSyncConfig + /api/admin/folderit/*, folder-structure based: watches "01 Initial"
  // folders directly rather than a configured column mapping), but it's the same "sync from
  // FolderIt" concept the reports above are, so it lives on this screen too instead of its own
  // separate menu entry.
  const [poSyncConfig, setPoSyncConfig] = useState(null);
  const [poSyncSaving, setPoSyncSaving] = useState(false);
  const [poSyncRunning, setPoSyncRunning] = useState(false);

  const loadPoSyncConfig = useCallback(() => {
    axios.get('/api/admin/folderit/config', { headers: authHeaders() })
      .then((res) => setPoSyncConfig(res.data))
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const savePoSyncConfig = (updatedFields) => {
    setPoSyncSaving(true);
    axios.post('/api/admin/folderit/config', updatedFields, { headers: authHeaders() })
      .then((res) => setPoSyncConfig(res.data))
      .catch((err) => setAlert({ type: 'danger', message: 'Failed to save PO sync configuration: ' + (err.response?.data?.message || err.message) }))
      .finally(() => setPoSyncSaving(false));
  };

  const runPoSyncNow = () => {
    setPoSyncRunning(true);
    axios.post('/api/admin/folderit/run-now', {}, { headers: authHeaders() })
      .then((res) => {
        setAlert({ type: 'success', message: `PO sync job executed: ${res.data.status}. Files processed: ${res.data.filesProcessed}` });
        loadPoSyncConfig();
      })
      .catch((err) => setAlert({ type: 'danger', message: 'PO sync job failed: ' + (err.response?.data?.message || err.message) }))
      .finally(() => setPoSyncRunning(false));
  };

  const loadFolderSync = useCallback(() => {
    axios.get('/api/admin/report-folder-sync', { headers: authHeaders() })
      .then((res) => {
        const map = {};
        (res.data || []).forEach((s) => { map[s.reportType] = s; });
        setFolderSyncByType(map);
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadStatuses = useCallback(() => {
    axios.get('/api/admin/excel-mappings', { headers: authHeaders() })
      .then((res) => {
        const map = {};
        (res.data || []).forEach((m) => { map[m.reportType] = { configured: m.configured, updatedAt: m.updatedAt }; });
        setStatusByType(map);
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadReportType = useCallback((reportType) => {
    setAlert(null);
    setFile(null);
    setExcelHeaders([]);
    setAvailableSheets([]);
    if (reportType === PO_SYNC_VALUE) {
      // No column mapping for PO -- MasterPurchaseOrderService reads fixed column positions.
      setTargetColumns([]);
      setColumnMap({});
      setLoading(false);
      return;
    }
    setLoading(true);
    const headers = authHeaders();
    Promise.all([
      axios.get(`/api/admin/excel-mappings/${reportType}`, { headers }).catch(() => ({ data: null })),
      axios.get(`/api/admin/excel-mappings/${reportType}/target-columns`, { headers }).catch(() => ({ data: [] })),
    ]).then(([mRes, cRes]) => {
      const mapping = mRes.data;
      const cols = cRes.data || [];
      setTargetColumns(cols);
      setSheetName(mapping?.sheetName || '');
      setHeaderRow(mapping?.headerRow || 5);
      // Keyed by "table:dbColumn", not just dbColumn -- header and item tables can share a
      // column name (e.g. vendor_invoice / vendor_invoice_item both have line_amount_net), and a
      // bare dbColumn key would make the header and item rows silently overwrite each other.
      const cm = {};
      cols.forEach((c) => { cm[`${c.table || 'header'}:${c.name}`] = NOT_MAPPED; });
      (mapping?.mapping || []).forEach((row) => { cm[`${row.table || 'header'}:${row.dbColumn}`] = row.excelColumn; });
      setColumnMap(cm);
    }).finally(() => setLoading(false));
  }, []);

  useEffect(() => { loadStatuses(); }, [loadStatuses]);
  useEffect(() => { loadFolderSync(); }, [loadFolderSync]);
  useEffect(() => { loadPoSyncConfig(); }, [loadPoSyncConfig]);
  useEffect(() => { loadReportType(selected); }, [selected, loadReportType]);

  const toggleFolderSyncEnabled = (reportType, enabled) => {
    axios.patch(`/api/admin/report-folder-sync/${reportType}`, { enabled }, { headers: { ...authHeaders(), 'Content-Type': 'application/json' } })
      .then(loadFolderSync)
      .catch(() => {});
  };

  const updateFolderSyncInterval = (reportType, intervalMinutes) => {
    axios.patch(`/api/admin/report-folder-sync/${reportType}`, { intervalMinutes }, { headers: { ...authHeaders(), 'Content-Type': 'application/json' } })
      .then(loadFolderSync)
      .catch(() => {});
  };

  const runFolderSyncNow = (reportType) => {
    setRunningNow(true);
    axios.post(`/api/admin/report-folder-sync/${reportType}/run`, {}, { headers: authHeaders() })
      .then(() => {
        setAlert({ type: 'success', message: 'Checked the folder just now — see the status below.' });
        loadFolderSync();
      })
      .catch((err) => {
        setAlert({ type: 'danger', message: err.response?.data?.error || 'Could not run the check.' });
      })
      .finally(() => setRunningNow(false));
  };

  const runInspect = () => {
    if (!file) {
      setAlert({ type: 'danger', message: 'Choose a sample Excel file first.' });
      return;
    }
    setInspecting(true);
    setAlert(null);
    const form = new FormData();
    form.append('file', file);
    const params = new URLSearchParams();
    if (sheetName) params.set('sheet', sheetName);
    params.set('headerRow', String(headerRow || 5));
    axios.post(`/api/admin/excel-mappings/${selected}/inspect?${params.toString()}`, form, {
      headers: { ...authHeaders(), 'Content-Type': 'multipart/form-data' },
    }).then((res) => {
      setExcelHeaders(res.data.headers || []);
      setAvailableSheets(res.data.sheets || []);
      setSheetName(res.data.sheet || sheetName);
      setAlert({ type: 'success', message: `Found ${res.data.headers?.length || 0} columns in "${res.data.sheet}" at row ${headerRow}.` });
    }).catch((err) => {
      setAlert({ type: 'danger', message: err.response?.data?.message || 'Could not read that file.' });
    }).finally(() => setInspecting(false));
  };

  const setMappingFor = (key, excelColumn) => {
    setColumnMap((m) => ({ ...m, [key]: excelColumn }));
  };

  const save = () => {
    setSaving(true);
    setAlert(null);
    const mapping = Object.entries(columnMap)
      .filter(([, excelColumn]) => excelColumn)
      .map(([key, excelColumn]) => {
        const sepIdx = key.indexOf(':');
        const table = key.slice(0, sepIdx);
        const dbColumn = key.slice(sepIdx + 1);
        return { dbColumn, excelColumn, table };
      });
    axios.put(`/api/admin/excel-mappings/${selected}`, {
      sheetName: sheetName || null,
      headerRow: Number(headerRow) || 5,
      mapping,
    }, { headers: { ...authHeaders(), 'Content-Type': 'application/json' } })
      .then(() => {
        setAlert({ type: 'success', message: 'Mapping saved.' });
        loadStatuses();
      })
      .catch((err) => {
        setAlert({ type: 'danger', message: err.response?.data?.message || 'Could not save this mapping.' });
      })
      .finally(() => setSaving(false));
  };

  // Every excel header we can offer in the dropdown: whatever the last inspect found, plus
  // anything already saved (so a saved mapping never disappears just because the admin hasn't
  // re-inspected a file yet this session).
  const headerOptions = Array.from(new Set([...excelHeaders, ...Object.values(columnMap).filter(Boolean)]))
    .sort((a, b) => a.localeCompare(b));

  const currentType = REPORT_TYPES.find((t) => t.value === selected);
  const mappableColumns = targetColumns.filter((c) => !c.systemManaged);
  const mappedCount = Object.values(columnMap).filter(Boolean).length;
  const headerColumns = targetColumns.filter((c) => (c.table || 'header') === 'header');
  const itemColumns = targetColumns.filter((c) => c.table === 'item');

  const downloadExport = () => {
    setDownloading(true);
    setAlert(null);
    const url = selected === 'ASN'
      ? '/api/vendor/asns/export.xlsx'
      : `/api/admin/excel-mappings/${selected}/export.xlsx`;
    axios.get(url, { headers: authHeaders(), responseType: 'blob' })
      .then((res) => {
        const objectUrl = window.URL.createObjectURL(new Blob([res.data]));
        const link = document.createElement('a');
        link.href = objectUrl;
        link.setAttribute('download', `${selected.toLowerCase()}-export.xlsx`);
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.URL.revokeObjectURL(objectUrl);
      })
      .catch(() => {
        setAlert({ type: 'danger', message: 'Could not generate the export — make sure the mapping is saved with at least one column.' });
      })
      .finally(() => setDownloading(false));
  };

  const isPoSync = selected === PO_SYNC_VALUE;
  const isCredentials = selected === CREDENTIALS_VALUE;

  return (
    <div className="p-4">
      <div className="mb-3">
        <h5 className="fw-bold mb-0">FolderIt Sync</h5>
        <div className="text-muted small">
          Credentials, Purchase Order auto-sync, and which column of each SAP report excel feeds
          which column of the real table for the rest. Column mapping is config only — it does not
          import data by itself.
        </div>
      </div>

      <div className="d-flex gap-2 flex-wrap mb-4">
        <button
          className={`btn btn-sm ${isCredentials ? 'btn-primary' : 'btn-outline-secondary'}`}
          onClick={() => setSelected(CREDENTIALS_VALUE)}
          style={{ borderRadius: 8 }}
        >
          Credentials
        </button>
        <button
          className={`btn btn-sm ${isPoSync ? 'btn-primary' : 'btn-outline-secondary'}`}
          onClick={() => setSelected(PO_SYNC_VALUE)}
          style={{ borderRadius: 8 }}
        >
          Purchase Orders
          <span className={`badge ms-2 ${poSyncConfig?.enabled ? 'bg-success-subtle text-success' : 'bg-secondary-subtle text-secondary'}`}>
            {poSyncConfig?.enabled ? 'Active' : 'Paused'}
          </span>
        </button>
        {REPORT_TYPES.map((t) => {
          const status = statusByType[t.value];
          const active = selected === t.value;
          return (
            <button
              key={t.value}
              className={`btn btn-sm ${active ? 'btn-primary' : 'btn-outline-secondary'}`}
              onClick={() => setSelected(t.value)}
              style={{ borderRadius: 8 }}
            >
              {t.label}
              <span
                className={`badge ms-2 ${status?.configured ? 'bg-success-subtle text-success' : 'bg-secondary-subtle text-secondary'}`}
              >
                {status?.configured ? 'Configured' : 'Empty'}
              </span>
            </button>
          );
        })}
      </div>

      {alert && <div className={`alert alert-${alert.type} py-1.5 mb-3 small`}>{alert.message}</div>}

      {isCredentials ? (
        <PlatformCredentialsPanel group="folderit" />
      ) : isPoSync ? (
        <div className="border rounded p-3">
          <p className="text-muted small mb-3">
            Automatically finds "01 Initial" folders anywhere in FolderIt, imports Excel files,
            creates POs, and moves files to "02 Process". No column mapping here — unlike the
            report types alongside it, PO import reads fixed column positions, not a configurable
            mapping.
          </p>
          <div className="row g-4">
            <div className="col-md-6">
              <label className="fw-semibold mb-2 text-dark">Job Status</label>
              <div className="form-check form-switch mb-3">
                <input
                  className="form-check-input"
                  type="checkbox"
                  role="switch"
                  checked={poSyncConfig?.enabled || false}
                  onChange={(e) => savePoSyncConfig({ isEnabled: e.target.checked })}
                  disabled={poSyncSaving}
                  style={{ cursor: 'pointer', transform: 'scale(1.2)', marginLeft: '-2em', marginTop: '0.3em' }}
                />
                <label className="form-check-label ms-3 fw-bold" style={{ color: poSyncConfig?.enabled ? 'var(--success-color)' : 'var(--text-muted)' }}>
                  {poSyncConfig?.enabled ? 'Active / Enabled' : 'Paused / Disabled'}
                </label>
              </div>

              <label className="fw-semibold mb-2 text-dark mt-3">Sync Interval</label>
              <select
                className="form-select form-select-sm shadow-sm"
                value={poSyncConfig?.intervalMinutes || 60}
                onChange={(e) => savePoSyncConfig({ intervalMinutes: parseInt(e.target.value, 10) })}
                disabled={poSyncSaving}
                style={{ borderRadius: '6px', maxWidth: '300px' }}
              >
                <option value={1}>Every 1 Minute (Testing)</option>
                <option value={5}>Every 5 Minutes</option>
                <option value={15}>Every 15 Minutes</option>
                <option value={30}>Every 30 Minutes</option>
                <option value={60}>Every 1 Hour</option>
                <option value={120}>Every 2 Hours</option>
                <option value={1440}>Every 24 Hours</option>
              </select>

              <label className="fw-semibold mb-2 text-dark mt-3">Recycle Bin Retention (days)</label>
              <input
                type="number"
                min={1}
                className="form-control form-control-sm shadow-sm"
                style={{ borderRadius: '6px', maxWidth: '300px' }}
                defaultValue={poSyncConfig?.recycleBinRetentionDays ?? 30}
                key={poSyncConfig?.recycleBinRetentionDays ?? 30}
                disabled={poSyncSaving}
                onBlur={(e) => {
                  const days = parseInt(e.target.value, 10);
                  if (days >= 1) savePoSyncConfig({ recycleBinRetentionDays: days });
                }}
              />
              <div className="form-text">
                A file sits in "02 Processed" for a fixed 30 days before moving to the recycle bin,
                then this is how long it stays there before FolderIt permanently purges it. Applies
                account-wide — anything else manually deleted in FolderIt is on this same clock.
              </div>
            </div>

            <div className="col-md-6 border-start ps-4">
              <div className="p-3 rounded bg-light border">
                <h6 className="fw-bold text-dark mb-3">Recent Execution Stats</h6>
                <div className="mb-2">
                  <span className="text-muted small">Last Run Time:</span>
                  <div className="fw-bold">{poSyncConfig?.lastRunTime ? new Date(poSyncConfig.lastRunTime).toLocaleString() : 'Never'}</div>
                </div>
                <div className="mb-2">
                  <span className="text-muted small">Last Status:</span>
                  <div className="fw-bold text-primary">{poSyncConfig?.lastRunStatus || '-'}</div>
                </div>
                <div className="mb-3">
                  <span className="text-muted small">Files Processed:</span>
                  <div className="fw-bold">{poSyncConfig?.filesProcessedLastRun || 0}</div>
                </div>

                <button
                  className="btn btn-sm btn-dark w-100 fw-bold shadow-sm mt-2"
                  onClick={() => { if (window.confirm('Run the PO sync job immediately?')) runPoSyncNow(); }}
                  disabled={poSyncRunning}
                  style={{ borderRadius: '6px' }}
                >
                  {poSyncRunning ? (
                    <><span className="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span> Running...</>
                  ) : (
                    <><i className="fas fa-play me-2"></i> Run Now (Force Sync)</>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <>
          <FolderSyncPanel
            status={folderSyncByType[selected]}
            onToggleEnabled={(enabled) => toggleFolderSyncEnabled(selected, enabled)}
            onIntervalChange={(mins) => updateFolderSyncInterval(selected, mins)}
            onRunNow={() => runFolderSyncNow(selected)}
            running={runningNow}
          />

          {loading ? (
            <div className="text-muted small">Loading…</div>
          ) : (
            <>
              <div className="border rounded p-3 mb-4">
                <div className="fw-semibold small mb-2">1. Read a sample "{currentType.label}" excel (optional)</div>
                <div className="text-muted small mb-2">
                  Only needed if you have a real file to match column names against — you can also just type the excel column name directly in step 2 below, no file required.
                </div>
                <div className="d-flex gap-2 flex-wrap align-items-end">
                  <div>
                    <label className="form-label small text-muted mb-1 d-block">File</label>
                    <input
                      type="file"
                      accept=".xlsx,.xls"
                      className="form-control form-control-sm"
                      style={{ width: 260 }}
                      onChange={(e) => setFile(e.target.files?.[0] || null)}
                    />
                  </div>
                  <div>
                    <label className="form-label small text-muted mb-1 d-block">Sheet (optional)</label>
                    {availableSheets.length > 0 ? (
                      <select className="form-select form-select-sm" style={{ width: 180 }} value={sheetName} onChange={(e) => setSheetName(e.target.value)}>
                        {availableSheets.map((s) => <option key={s} value={s}>{s}</option>)}
                      </select>
                    ) : (
                      <input
                        type="text"
                        className="form-control form-control-sm"
                        style={{ width: 180 }}
                        placeholder="first sheet"
                        value={sheetName}
                        onChange={(e) => setSheetName(e.target.value)}
                      />
                    )}
                  </div>
                  <div>
                    <label className="form-label small text-muted mb-1 d-block">Header row</label>
                    <input
                      type="number"
                      min={1}
                      className="form-control form-control-sm"
                      style={{ width: 90 }}
                      value={headerRow}
                      onChange={(e) => setHeaderRow(e.target.value)}
                    />
                  </div>
                  <Button onClick={runInspect} disabled={inspecting}>{inspecting ? 'Reading…' : 'Read columns'}</Button>
                </div>
                <div className="form-text">
                  SAP exports for this app put the real header on row 5 (title + legend rows above it) — adjust if this file is different.
                </div>
              </div>

              <div className="border rounded p-3">
                <div className="d-flex justify-content-between align-items-center mb-2">
                  <div className="fw-semibold small">
                    2. Map "{currentType.table}" columns to excel columns
                    <span className="text-muted fw-normal ms-2">({mappedCount} of {mappableColumns.length} mapped)</span>
                  </div>
                  <div className="d-flex gap-2">
                    <button
                      className="btn btn-sm btn-outline-secondary"
                      onClick={downloadExport}
                      disabled={downloading || mappedCount === 0}
                      title={mappedCount === 0 ? 'Save a mapping with at least one column first' : 'Download a real export using this mapping'}
                    >
                      {downloading ? 'Generating…' : 'Download export'}
                    </button>
                    <Button onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save mapping'}</Button>
                  </div>
                </div>
                {targetColumns.length === 0 ? (
                  <div className="text-muted small">No columns found for this table.</div>
                ) : itemColumns.length === 0 ? (
                  <ColumnMappingTable columns={headerColumns} columnMap={columnMap} setMappingFor={setMappingFor} headerOptions={headerOptions} />
                ) : (
                  <>
                    <div className="text-uppercase text-muted small fw-bold mb-1" style={{ letterSpacing: '0.03em' }}>Header</div>
                    <ColumnMappingTable columns={headerColumns} columnMap={columnMap} setMappingFor={setMappingFor} headerOptions={headerOptions} />
                    <div className="text-uppercase text-muted small fw-bold mb-1 mt-3" style={{ letterSpacing: '0.03em' }}>Line items</div>
                    <ColumnMappingTable columns={itemColumns} columnMap={columnMap} setMappingFor={setMappingFor} headerOptions={headerOptions} />
                  </>
                )}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
};

const ColumnMappingTable = ({ columns, columnMap, setMappingFor, headerOptions }) => {
  const datalistId = React.useId();
  return (
  <div className="table-responsive mb-2">
    <table className="table table-sm align-middle">
      <thead>
        <tr>
          <th style={{ width: '35%' }}>Column</th>
          <th style={{ width: '15%' }}>Type</th>
          <th>Excel column</th>
        </tr>
      </thead>
      <tbody>
        {columns.map((c) => {
          const key = `${c.table || 'header'}:${c.name}`;
          return (
          <tr key={key} className={c.systemManaged ? 'text-muted' : undefined}>
            <td>
              <span className="fw-semibold" style={{ fontSize: 13 }}>{c.name}</span>
              {!c.nullable && !c.systemManaged && <span className="text-danger ms-1" title="required">*</span>}
            </td>
            <td className="text-muted small">{c.type}</td>
            <td>
              {c.systemManaged ? (
                <span className="badge bg-secondary-subtle text-secondary" title={c.systemManagedReason}>
                  <i className="fas fa-lock me-1" style={{ fontSize: 10 }} />
                  {c.systemManagedReason}
                </span>
              ) : (
                <input
                  type="text"
                  list={datalistId}
                  className="form-control form-control-sm"
                  placeholder="— not mapped — (type or pick a column name)"
                  value={columnMap[key] || NOT_MAPPED}
                  onChange={(e) => setMappingFor(key, e.target.value)}
                />
              )}
            </td>
          </tr>
          );
        })}
      </tbody>
    </table>
    <datalist id={datalistId}>
      {headerOptions.map((h) => <option key={h} value={h} />)}
    </datalist>
  </div>
  );
};

const FolderSyncPanel = ({ status, onToggleEnabled, onIntervalChange, onRunNow, running }) => {
  if (!status) {
    return (
      <div className="border rounded p-3 mb-3 bg-light">
        <div className="d-flex align-items-center gap-2 text-muted small">
          <i className="fas fa-folder" />
          Not connected to a FolderIt folder — this report isn't watched automatically yet.
        </div>
      </div>
    );
  }

  const lastRun = status.lastRunAt ? new Date(status.lastRunAt).toLocaleString() : 'Never run yet';

  return (
    <div className="border rounded p-3 mb-3">
      <div className="d-flex justify-content-between align-items-start flex-wrap gap-3">
        <div>
          <div className="fw-semibold small mb-1">
            <i className="fas fa-folder-open me-1 text-warning" />
            Connected folder: {status.folderName
              ? <span className="fw-bold">{status.folderName}</span>
              : <span className="text-muted">(could not resolve name)</span>}
            <span className="text-muted ms-2" style={{ fontSize: 11 }}>uid: {status.folderitFolderUid}</span>
          </div>
          <div className="text-muted small">
            Checks every
            <input
              type="number"
              min={1}
              className="form-control form-control-sm d-inline-block mx-1"
              style={{ width: 60 }}
              defaultValue={status.intervalMinutes}
              onBlur={(e) => {
                const v = Number(e.target.value);
                if (v > 0 && v !== status.intervalMinutes) onIntervalChange(v);
              }}
            />
            minutes for new or changed excel files, and imports them using this mapping.
          </div>
          <div className="text-muted small mt-1">
            Last checked: {lastRun}
            {status.filesProcessedLastRun > 0 && <span className="text-success ms-2">({status.filesProcessedLastRun} file{status.filesProcessedLastRun === 1 ? '' : 's'} imported)</span>}
            {status.lastRunStatus && <div className="mt-1" style={{ fontSize: 11 }}>{status.lastRunStatus}</div>}
          </div>
        </div>
        <div className="d-flex gap-2 align-items-center">
          <div className="form-check form-switch">
            <input
              className="form-check-input"
              type="checkbox"
              role="switch"
              checked={status.enabled}
              onChange={(e) => onToggleEnabled(e.target.checked)}
            />
            <label className="form-check-label small text-muted">{status.enabled ? 'Enabled' : 'Paused'}</label>
          </div>
          <button className="btn btn-sm btn-outline-secondary" onClick={onRunNow} disabled={running}>
            {running ? 'Checking…' : 'Check now'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default AdminExcelMappings;
