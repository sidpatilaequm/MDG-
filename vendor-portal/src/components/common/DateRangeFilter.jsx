import React, { useEffect, useMemo, useRef, useState } from 'react';

// Shared date-range filter -- preset dropdown (Today/This Week/.../Custom Range/All Time),
// extracted from PurchaseOrder.jsx (the first screen to get this) so every other screen uses the
// same UX instead of a one-off date picker. Usage:
//
//   const dateFilter = useDateRangeFilter();
//   ...
//   <DateRangeFilterControl {...dateFilter} />
//   ...
//   const visible = rows.filter(r => dateFilter.isWithinRange(r.someDateField));
//   {dateFilter.rangeSubtext && <span>{dateFilter.rangeSubtext}</span>}

export const TIME_PRESETS_PRIMARY = ['Today', 'This Week', 'This Month', 'This Quarter', 'This Year'];
export const TIME_PRESETS_PREVIOUS = ['Yesterday', 'Previous Week', 'Previous Month', 'Previous Quarter', 'Previous Year'];

// Backend date values are "YYYY-MM-DD" (optionally with a time part); parsed at midday so a
// timezone can't shift the calendar day, same convention as serviceEntryShared.jsx's fmtDate.
export const parseDateSafe = (val) => {
  if (!val) return null;
  if (val instanceof Date) return val;
  if (typeof val === 'string') {
    const parts = val.trim().split('T')[0].split('-');
    if (parts.length === 3) {
      const y = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10) - 1;
      const d = parseInt(parts[2], 10);
      if (!isNaN(y) && !isNaN(m) && !isNaN(d)) {
        return new Date(y, m, d, 12, 0, 0);
      }
    }
  }
  const parsed = new Date(val);
  return isNaN(parsed.getTime()) ? null : parsed;
};

export const getDateRangeForPreset = (preset, customStart, customEnd) => {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const day = now.getDate();

  switch (preset) {
    case 'Today': {
      const s = new Date(year, month, day, 0, 0, 0, 0);
      const e = new Date(year, month, day, 23, 59, 59, 999);
      return { start: s, end: e, label: 'Today' };
    }
    case 'Yesterday': {
      const s = new Date(year, month, day - 1, 0, 0, 0, 0);
      const e = new Date(year, month, day - 1, 23, 59, 59, 999);
      return { start: s, end: e, label: 'Yesterday' };
    }
    case 'This Week': {
      const dow = now.getDay();
      const diffToMon = (dow === 0 ? -6 : 1) - dow;
      const s = new Date(year, month, day + diffToMon, 0, 0, 0, 0);
      const e = new Date(year, month, day + diffToMon + 6, 23, 59, 59, 999);
      return { start: s, end: e, label: 'This Week' };
    }
    case 'Previous Week': {
      const dow = now.getDay();
      const diffToMon = (dow === 0 ? -6 : 1) - dow;
      const s = new Date(year, month, day + diffToMon - 7, 0, 0, 0, 0);
      const e = new Date(year, month, day + diffToMon - 1, 23, 59, 59, 999);
      return { start: s, end: e, label: 'Previous Week' };
    }
    case 'This Month': {
      const s = new Date(year, month, 1, 0, 0, 0, 0);
      const e = new Date(year, month + 1, 0, 23, 59, 59, 999);
      return { start: s, end: e, label: 'This Month' };
    }
    case 'Previous Month': {
      const s = new Date(year, month - 1, 1, 0, 0, 0, 0);
      const e = new Date(year, month, 0, 23, 59, 59, 999);
      return { start: s, end: e, label: 'Previous Month' };
    }
    case 'This Quarter': {
      let qStartMonth, qEndMonth, qYear = year;
      if (month >= 3 && month <= 5) { qStartMonth = 3; qEndMonth = 5; }
      else if (month >= 6 && month <= 8) { qStartMonth = 6; qEndMonth = 8; }
      else if (month >= 9 && month <= 11) { qStartMonth = 9; qEndMonth = 11; }
      else { qStartMonth = 0; qEndMonth = 2; }
      const s = new Date(qYear, qStartMonth, 1, 0, 0, 0, 0);
      const e = new Date(qYear, qEndMonth + 1, 0, 23, 59, 59, 999);
      return { start: s, end: e, label: 'This Quarter' };
    }
    case 'Previous Quarter': {
      let qStartMonth, qEndMonth, qYear = year;
      if (month >= 3 && month <= 5) { qStartMonth = 0; qEndMonth = 2; }
      else if (month >= 6 && month <= 8) { qStartMonth = 3; qEndMonth = 5; }
      else if (month >= 9 && month <= 11) { qStartMonth = 6; qEndMonth = 8; }
      else { qStartMonth = 9; qEndMonth = 11; qYear = year - 1; }
      const s = new Date(qYear, qStartMonth, 1, 0, 0, 0, 0);
      const e = new Date(qYear, qEndMonth + 1, 0, 23, 59, 59, 999);
      return { start: s, end: e, label: 'Previous Quarter' };
    }
    case 'This Year': {
      // Indian Financial Year: 01/04 to 31/03 (matches ERP format e.g. From 01/04/2026 To 31/03/2027)
      const fyStartYear = month >= 3 ? year : year - 1;
      const s = new Date(fyStartYear, 3, 1, 0, 0, 0, 0);
      const e = new Date(fyStartYear + 1, 2, 31, 23, 59, 59, 999);
      return { start: s, end: e, label: 'This Year' };
    }
    case 'Previous Year': {
      const fyStartYear = (month >= 3 ? year : year - 1) - 1;
      const s = new Date(fyStartYear, 3, 1, 0, 0, 0, 0);
      const e = new Date(fyStartYear + 1, 2, 31, 23, 59, 59, 999);
      return { start: s, end: e, label: 'Previous Year' };
    }
    case 'Custom Range': {
      if (!customStart && !customEnd) return { start: null, end: null, label: 'Custom Range' };
      const s = customStart ? new Date(customStart + 'T00:00:00') : null;
      const e = customEnd ? new Date(customEnd + 'T23:59:59.999') : null;
      return { start: s, end: e, label: 'Custom Range' };
    }
    case 'All Time':
    default:
      return { start: null, end: null, label: 'All Time' };
  }
};

export const formatRangeSubtext = (start, end) => {
  if (!start && !end) return null;
  const pad = (n) => String(n).padStart(2, '0');
  const fmt = (d) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
  if (start && end) return `From ${fmt(start)} To ${fmt(end)}`;
  if (start) return `From ${fmt(start)}`;
  return `To ${fmt(end)}`;
};

// Every list on the site should default to most-recent-first. `by` is either a field name
// ('invoiceDate') or an accessor (r => r.someField); rows without a parseable date sort last,
// not first, so a handful of bad/missing dates don't float to the top. Always returns a new
// array (doesn't mutate the input), so it's safe to chain straight off a .filter().
export const sortByDateDesc = (rows, by) => {
  const dateOf = typeof by === 'function' ? by : (r) => r?.[by];
  return [...rows].sort((a, b) => {
    const da = parseDateSafe(dateOf(a));
    const db = parseDateSafe(dateOf(b));
    if (!da && !db) return 0;
    if (!da) return 1;
    if (!db) return -1;
    return db.getTime() - da.getTime();
  });
};

export const useDateRangeFilter = (initialPreset = 'All Time') => {
  const [preset, setPreset] = useState(initialPreset);
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  const range = useMemo(() => getDateRangeForPreset(preset, customStart, customEnd), [preset, customStart, customEnd]);
  const rangeSubtext = useMemo(() => formatRangeSubtext(range.start, range.end), [range]);

  const isWithinRange = useMemo(() => {
    if (!range.start && !range.end) return () => true;
    const startMs = range.start ? range.start.getTime() : null;
    const endMs = range.end ? range.end.getTime() : null;
    return (dateVal) => {
      const d = parseDateSafe(dateVal);
      if (!d) return false;
      const t = d.getTime();
      if (startMs !== null && t < startMs) return false;
      if (endMs !== null && t > endMs) return false;
      return true;
    };
  }, [range]);

  const reset = () => { setPreset('All Time'); setCustomStart(''); setCustomEnd(''); };

  return { preset, setPreset, customStart, setCustomStart, customEnd, setCustomEnd, range, rangeSubtext, isWithinRange, reset };
};

// The button + dropdown UI. Takes exactly the props useDateRangeFilter() returns (spread them in)
// -- open/close state and click-outside handling are kept internal, not lifted to the caller.
export const DateRangeFilterControl = ({ preset, setPreset, customStart, setCustomStart, customEnd, setCustomEnd, reset, style }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const pick = (p) => { setPreset(p); setOpen(false); };

  return (
    <div className="position-relative" style={{ minWidth: '220px', ...style }} ref={ref}>
      <div
        tabIndex={0}
        role="button"
        aria-label="Filter by date range"
        aria-expanded={open}
        className="form-select border-light-subtle shadow-sm d-flex justify-content-between align-items-center bg-white"
        style={{
          borderRadius: '8px',
          padding: '10px 16px',
          cursor: 'pointer',
          height: '42px',
          borderColor: preset !== 'All Time' ? '#293383' : undefined,
          backgroundColor: preset !== 'All Time' ? 'rgba(41, 51, 131, 0.04)' : '#ffffff',
        }}
        onClick={() => setOpen(!open)}
      >
        <div className="d-flex align-items-center text-truncate me-1" style={{ fontSize: '13px' }}>
          <i className="fas fa-calendar-alt text-primary me-2 flex-shrink-0"></i>
          <span className="text-truncate">
            {preset === 'All Time' ? (
              <span className="text-muted">Date Range: All Time</span>
            ) : (
              <span>Date Range: <strong className="text-dark">{preset}</strong></span>
            )}
          </span>
        </div>
        {preset !== 'All Time' && (
          <i
            className="fas fa-times-circle text-muted ms-1 flex-shrink-0"
            style={{ cursor: 'pointer', fontSize: '12px' }}
            onClick={(e) => { e.stopPropagation(); reset(); }}
            title="Reset Date Range"
          ></i>
        )}
      </div>

      {open && (
        <div
          className="position-absolute bg-white shadow-lg border rounded-3 p-2"
          style={{ top: '100%', left: 0, right: 0, zIndex: 1050, marginTop: '4px', minWidth: '260px', maxHeight: '380px', overflowY: 'auto' }}
        >
          <div className="px-2 py-1 text-muted text-uppercase fw-bold" style={{ fontSize: '10px', letterSpacing: '0.5px' }}>Quick Periods</div>
          {TIME_PRESETS_PRIMARY.map((p) => (
            <div
              key={p}
              className={`d-flex align-items-center justify-content-between px-3 py-2 rounded-2 ${preset === p ? 'bg-primary text-white fw-bold' : 'text-dark'}`}
              style={{ fontSize: '12.5px', cursor: 'pointer', backgroundColor: preset === p ? '#293383' : undefined }}
              onMouseEnter={(e) => { if (preset !== p) e.currentTarget.style.backgroundColor = '#f1f5f9'; }}
              onMouseLeave={(e) => { if (preset !== p) e.currentTarget.style.backgroundColor = 'transparent'; }}
              onClick={() => pick(p)}
            >
              <span>{p}</span>
              {preset === p && <i className="fas fa-check small text-white"></i>}
            </div>
          ))}

          <hr className="my-1 border-light-subtle" />
          <div className="px-2 py-1 text-muted text-uppercase fw-bold" style={{ fontSize: '10px', letterSpacing: '0.5px' }}>Previous Periods</div>
          {TIME_PRESETS_PREVIOUS.map((p) => (
            <div
              key={p}
              className={`d-flex align-items-center justify-content-between px-3 py-2 rounded-2 ${preset === p ? 'bg-primary text-white fw-bold' : 'text-dark'}`}
              style={{ fontSize: '12.5px', cursor: 'pointer', backgroundColor: preset === p ? '#293383' : undefined }}
              onMouseEnter={(e) => { if (preset !== p) e.currentTarget.style.backgroundColor = '#f1f5f9'; }}
              onMouseLeave={(e) => { if (preset !== p) e.currentTarget.style.backgroundColor = 'transparent'; }}
              onClick={() => pick(p)}
            >
              <span>{p}</span>
              {preset === p && <i className="fas fa-check small text-white"></i>}
            </div>
          ))}

          <hr className="my-1 border-light-subtle" />
          <div className="px-2 py-1 text-muted text-uppercase fw-bold" style={{ fontSize: '10px', letterSpacing: '0.5px' }}>Custom</div>
          <div
            className={`d-flex align-items-center justify-content-between px-3 py-2 rounded-2 ${preset === 'Custom Range' ? 'bg-primary text-white fw-bold' : 'text-dark'}`}
            style={{ fontSize: '12.5px', cursor: 'pointer', backgroundColor: preset === 'Custom Range' ? '#293383' : undefined }}
            onMouseEnter={(e) => { if (preset !== 'Custom Range') e.currentTarget.style.backgroundColor = '#f1f5f9'; }}
            onMouseLeave={(e) => { if (preset !== 'Custom Range') e.currentTarget.style.backgroundColor = 'transparent'; }}
            onClick={() => setPreset('Custom Range')}
          >
            <span>Custom Range</span>
            {preset === 'Custom Range' && <i className="fas fa-check small text-white"></i>}
          </div>

          {preset === 'Custom Range' && (
            <div className="p-2 mt-1 bg-light rounded-2 border">
              <div className="mb-2">
                <label className="text-muted small fw-semibold mb-1" style={{ fontSize: '11px' }}>From Date</label>
                <input type="date" className="form-control form-control-sm" value={customStart} onChange={(e) => setCustomStart(e.target.value)} />
              </div>
              <div className="mb-2">
                <label className="text-muted small fw-semibold mb-1" style={{ fontSize: '11px' }}>To Date</label>
                <input type="date" className="form-control form-control-sm" value={customEnd} onChange={(e) => setCustomEnd(e.target.value)} />
              </div>
              <button className="btn btn-sm btn-primary w-100 fw-bold" style={{ fontSize: '11px', backgroundColor: '#293383' }} onClick={() => setOpen(false)}>
                Apply Range
              </button>
            </div>
          )}

          <hr className="my-1 border-light-subtle" />
          <div
            className={`d-flex align-items-center justify-content-between px-3 py-2 rounded-2 ${preset === 'All Time' ? 'bg-secondary bg-opacity-10 text-primary fw-bold' : 'text-muted'}`}
            style={{ fontSize: '12px', cursor: 'pointer' }}
            onMouseEnter={(e) => { if (preset !== 'All Time') e.currentTarget.style.backgroundColor = '#f1f5f9'; }}
            onMouseLeave={(e) => { if (preset !== 'All Time') e.currentTarget.style.backgroundColor = 'transparent'; }}
            onClick={() => { reset(); setOpen(false); }}
          >
            <span>All Time (Show All)</span>
            {preset === 'All Time' && <i className="fas fa-check small"></i>}
          </div>
        </div>
      )}
    </div>
  );
};
