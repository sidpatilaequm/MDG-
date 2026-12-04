import React, { useEffect, useState, useCallback, useMemo } from 'react';
import axios from 'axios';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Cell,
  RadialBarChart, RadialBar, PolarAngleAxis, LineChart, Line, Dot,
} from 'recharts';
import PageHeader from '../common/PageHeader';

// "Is everything working, is anything stuck, what needs attention" — one screen, plain words,
// no stack traces. See backend_java's OpsDashboardController for exactly what feeds this and
// what's deliberately left out because nothing tracks it yet (approval emails, login lockouts).
const authHeaders = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('auth_token')}` } });

const STATUS_COLOR = { green: '#1f9d55', amber: '#c9820a', red: '#d64545' };
const STATUS_LABEL = { green: 'All good', amber: 'Needs a look', red: 'Down' };

const StatusDot = ({ status }) => (
  <span
    style={{
      display: 'inline-block', width: 10, height: 10, borderRadius: '50%',
      background: STATUS_COLOR[status] || '#999', marginRight: 8, flexShrink: 0,
    }}
  />
);

const StatusTile = ({ name, status, message }) => (
  <div className="card border-0 shadow-sm h-100" style={{ borderLeft: `4px solid ${STATUS_COLOR[status] || '#999'}` }}>
    <div className="card-body py-3">
      <div className="d-flex align-items-center justify-content-between mb-1">
        <span className="fw-semibold small">{name}</span>
        <span className="d-flex align-items-center small text-muted"><StatusDot status={status} />{STATUS_LABEL[status] || status}</span>
      </div>
      <div className="text-muted small">{message}</div>
    </div>
  </div>
);

/** CPU/RAM/disk are numbers, not a plain up-or-down state, so they get a small radial gauge
 *  instead of a text tile — the % is the same value the plain-English message already names,
 *  just also drawn. Null pct (metric unavailable on this OS) falls back to the text-only tile. */
const GaugeTile = ({ name, status, message, pct }) => {
  if (pct == null) return <StatusTile name={name} status={status} message={message} />;
  const data = [{ value: Math.max(0, Math.min(100, pct)) }];
  const color = STATUS_COLOR[status] || '#999';
  return (
    <div className="card border-0 shadow-sm h-100">
      <div className="card-body py-3 d-flex align-items-center gap-3">
        <div style={{ width: 72, height: 72, flexShrink: 0, position: 'relative' }}>
          <ResponsiveContainer width="100%" height="100%">
            <RadialBarChart
              data={data} innerRadius="72%" outerRadius="100%" startAngle={90} endAngle={-270}
              barSize={8}
            >
              <PolarAngleAxis type="number" domain={[0, 100]} angleAxisId={0} tick={false} />
              <RadialBar dataKey="value" cornerRadius={4} fill={color} background={{ fill: '#eef0f2' }} isAnimationActive={false} />
            </RadialBarChart>
          </ResponsiveContainer>
          <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700, color }}>
            {Math.round(pct)}%
          </div>
        </div>
        <div className="min-w-0">
          <div className="d-flex align-items-center small text-muted mb-1"><StatusDot status={status} />{STATUS_LABEL[status] || status}</div>
          <div className="fw-semibold small">{name}</div>
          <div className="text-muted small">{message}</div>
        </div>
      </div>
    </div>
  );
};

/** CPU/RAM/disk over the last 24h — real history from server_health_history (written once a
 *  minute by the existing health-check script), not the gauges' own "right now" numbers. Hidden
 *  entirely until that history starts accumulating, same as every other chart here. */
const ServerTrendChart = ({ points }) => {
  if (!points || points.length === 0) return null;
  const chartData = points.map((p, i) => ({ ...p, idx: i }));
  const fmtTime = (iso) => { try { return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };
  return (
    <div className="card border-0 shadow-sm mb-4">
      <div className="card-body">
        <div className="fw-semibold small mb-2">Server load over the last 24 hours</div>
        <div className="d-flex gap-3 small text-muted mb-2">
          <span><span style={{ color: '#C0761A' }}>■</span> CPU</span>
          <span><span style={{ color: '#1E7773' }}>■</span> Memory</span>
          <span><span style={{ color: '#4655B0' }}>■</span> Disk</span>
        </div>
        <ResponsiveContainer width="100%" height={180}>
          <LineChart data={chartData} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="time" tickFormatter={fmtTime} tick={{ fontSize: 11 }} minTickGap={40} />
            <YAxis domain={[0, 100]} tickFormatter={(v) => `${v}%`} tick={{ fontSize: 12 }} width={44} />
            <Tooltip labelFormatter={fmtTime} formatter={(v, name) => [`${Number(v).toFixed(0)}%`, name]} />
            <Line type="monotone" dataKey="cpuPct" name="CPU" stroke="#C0761A" strokeWidth={1.5} dot={false} isAnimationActive={false} connectNulls />
            <Line type="monotone" dataKey="ramPct" name="Memory" stroke="#1E7773" strokeWidth={1.5} dot={false} isAnimationActive={false} connectNulls />
            <Line type="monotone" dataKey="diskPct" name="Disk" stroke="#4655B0" strokeWidth={1.5} dot={false} isAnimationActive={false} connectNulls />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};

const fmtMb = (mb) => (mb == null ? '—' : mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${mb} MB`);
const fmtGb = (gb) => (gb == null ? '—' : `${gb.toFixed(1)} GB`);
const DISK_COLOR = { app: '#4F7DFF', mysql: '#1E7773', bugsink: '#8A3E73', system: '#b7bcc4' };
const CATEGORY_KEY = {
  'Application code & builds': 'app',
  MySQL: 'mysql',
  'Error tracking (Bugsink)': 'bugsink',
  'Everything else (OS, packages, other services)': 'system',
};

/** One cohesive disk-usage card: the real total capacity up top (so the breakdown below has
 *  something to reconcile against instead of floating on its own), the 4-bucket category split
 *  as a single stacked bar sized against that total, and the "Application code & builds"
 *  category expands in place to show its real per-repo `du` breakdown rather than living as a
 *  second, disconnected card. All real numbers — total/free from the live filesystem, the
 *  category and per-app split from the health check's `du` runs. Hidden until history exists. */
const DiskUsageCard = ({ totalGb, usedGb, freeGb, categories, appCategories }) => {
  const [appOpen, setAppOpen] = useState(true);
  if (!categories || categories.length === 0) return null;
  const totalMb = totalGb != null ? totalGb * 1000 : categories.reduce((s, c) => s + (c.mb || 0), 0) || 1;
  const appMax = Math.max(1, ...(appCategories || []).map((c) => c.mb || 0));
  return (
    <div className="card border-0 shadow-sm mb-4">
      <div className="card-body">
        <div className="d-flex align-items-baseline justify-content-between mb-1">
          <div className="fw-semibold small">Disk usage</div>
          {totalGb != null && (
            <div className="text-muted small">
              <span className="fw-semibold text-body">{fmtGb(usedGb)}</span> used of {fmtGb(totalGb)} · {fmtGb(freeGb)} free
            </div>
          )}
        </div>

        {/* One stacked bar, segments sized against real total disk capacity — not just the
            categories' own sum — so a viewer can see at a glance how much of the disk is still
            unaccounted-for free space. */}
        <div className="d-flex mb-2" style={{ height: 10, background: '#eef0f2', borderRadius: 5, overflow: 'hidden' }}>
          {categories.map((c) => (
            <div key={c.name} style={{ height: '100%', width: `${(100 * (c.mb || 0)) / totalMb}%`, background: DISK_COLOR[CATEGORY_KEY[c.name]] || '#999' }} />
          ))}
        </div>

        {categories.map((c) => {
          const key = CATEGORY_KEY[c.name];
          const isApp = key === 'app';
          return (
            <div key={c.name} className="mb-1">
              <div
                className="d-flex align-items-center justify-content-between small py-1"
                style={{ cursor: isApp && appCategories?.length ? 'pointer' : 'default' }}
                onClick={() => isApp && appCategories?.length && setAppOpen((o) => !o)}
              >
                <span className="d-flex align-items-center">
                  <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: DISK_COLOR[key] || '#999', marginRight: 8 }} />
                  {c.name}
                  {isApp && appCategories?.length > 0 && <span className="text-muted ms-2">{appOpen ? '▾' : '▸'}</span>}
                </span>
                <span>
                  <span className="fw-semibold">{fmtMb(c.mb)}</span>
                  <span className="text-muted ms-2">{totalMb ? `${Math.round((100 * (c.mb || 0)) / totalMb)}%` : ''}</span>
                </span>
              </div>

              {isApp && appOpen && appCategories?.length > 0 && (
                <div className="ms-3 ps-2 mb-2" style={{ borderLeft: '2px solid #eef0f2' }}>
                  {appCategories.map((a) => (
                    <div key={a.name} className="mb-2">
                      <div className="d-flex justify-content-between small mb-1">
                        <span>{a.name}</span>
                        <span className="text-muted">{fmtMb(a.mb)}</span>
                      </div>
                      <div style={{ height: 5, background: '#eef0f2', borderRadius: 3, overflow: 'hidden' }}>
                        <div style={{ height: '100%', width: `${Math.max(1, (100 * (a.mb || 0)) / appMax)}%`, background: DISK_COLOR.app }} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

/** Real per-service memory and CPU%, straight from systemd's own cgroup accounting — not
 *  estimated. Hidden until the health check's next run after this feature deployed. */
const ServiceResourceCard = ({ services }) => {
  if (!services || services.length === 0) return null;
  const maxMem = Math.max(1, ...services.map((s) => s.memoryMb || 0));
  return (
    <div className="card border-0 shadow-sm mb-4">
      <div className="card-body">
        <div className="fw-semibold small mb-3">What each service is actually using right now</div>
        <div className="table-responsive">
          <table className="table table-sm align-middle mb-0">
            <thead><tr className="text-muted small"><th>Service</th><th style={{ width: '40%' }}>Memory</th><th className="text-end">CPU</th></tr></thead>
            <tbody>
              {services.map((s) => (
                <tr key={s.service}>
                  <td className="small fw-semibold">{s.service}</td>
                  <td>
                    <div className="d-flex align-items-center gap-2">
                      <div style={{ height: 6, flex: 1, background: '#eef0f2', borderRadius: 3, overflow: 'hidden' }}>
                        <div style={{ height: '100%', width: `${Math.max(1, (100 * (s.memoryMb || 0)) / maxMem)}%`, background: '#4F7DFF' }} />
                      </div>
                      <span className="small text-muted" style={{ minWidth: 56, textAlign: 'right' }}>{fmtMb(s.memoryMb)}</span>
                    </div>
                  </td>
                  <td className="text-end small text-muted">{s.cpuPct == null ? '—' : `${s.cpuPct.toFixed(1)}%`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

const fmtLatency = (v) => (v == null ? '—' : v >= 1000 ? `${(v / 1000).toFixed(2)} s` : `${v.toFixed(0)} ms`);
const fmtPct1 = (v) => (v == null ? '—' : `${v.toFixed(1)}%`);
const fmtReqps = (v) => (v == null ? '—' : v.toFixed(2));

/** One service's live request rate / p95 / error rate — real numbers from Prometheus (scraping
 *  this same server's own /actuator/prometheus and /metrics every 15s), not estimated. */
const ApiMeterCard = ({ name, color, reqps, p95Ms, errorPct }) => {
  const hot = errorPct != null && errorPct > 5;
  const warm = !hot && errorPct != null && errorPct > 1;
  return (
    <div className="card border-0 shadow-sm h-100" style={{ borderLeft: `4px solid ${color}` }}>
      <div className="card-body py-3">
        <div className="fw-semibold small mb-2">{name}</div>
        <div className="d-flex justify-content-between text-center">
          <div>
            <div className="fw-bold" style={{ fontSize: 20 }}>{fmtReqps(reqps)}</div>
            <div className="text-muted small">req/s</div>
          </div>
          <div>
            <div className="fw-bold" style={{ fontSize: 20 }}>{fmtLatency(p95Ms)}</div>
            <div className="text-muted small">p95</div>
          </div>
          <div>
            <div className="fw-bold" style={{ fontSize: 20, color: hot ? '#d64545' : warm ? '#c9820a' : '#1f9d55' }}>{fmtPct1(errorPct)}</div>
            <div className="text-muted small">errors</div>
          </div>
        </div>
      </div>
    </div>
  );
};

const ENDPOINT_COLS = [
  ['method', 'Method', ''], ['route', 'Route', ''], ['callsPerSec', 'Calls/sec', 'r'],
  ['p50Ms', 'p50', 'r'], ['p95Ms', 'p95', 'r'], ['errorPct', 'Error %', 'r'], ['cpuMs', 'CPU avg', 'r'],
];

/** Every endpoint this service actually serves, sorted slowest-first by default — real latency
 *  and error rate per route template (not raw URLs with ids), sourced from the same Prometheus
 *  histograms the "API performance" Grafana dashboard reads. Sortable, searchable. */
const ApiEndpointTable = ({ title, rows, showCpu }) => {
  const [sort, setSort] = useState({ key: 'p95Ms', dir: -1 });
  const [q, setQ] = useState('');
  if (!rows || rows.length === 0) return null;
  const cols = showCpu ? ENDPOINT_COLS : ENDPOINT_COLS.filter(([key]) => key !== 'cpuMs');
  const filtered = q ? rows.filter((r) => r.route.toLowerCase().includes(q.toLowerCase())) : rows;
  const sorted = [...filtered].sort((a, b) => {
    const x = a[sort.key], y = b[sort.key];
    if (typeof x === 'string') return x.localeCompare(y) * sort.dir;
    return ((x ?? -1) - (y ?? -1)) * sort.dir;
  });
  const setSortKey = (key) => setSort((s) => ({ key, dir: s.key === key ? -s.dir : (key === 'method' || key === 'route' ? 1 : -1) }));
  return (
    <div className="card border-0 shadow-sm mb-4">
      <div className="card-body">
        <div className="d-flex align-items-center justify-content-between mb-3">
          <div className="fw-semibold small">{title}</div>
          <input type="search" className="form-control form-control-sm" style={{ width: 220 }} placeholder="Search route" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="table-responsive">
          <table className="table table-sm table-hover align-middle mb-0">
            <thead>
              <tr className="text-muted small">
                {cols.map(([key, label, align]) => (
                  <th key={key} className={align === 'r' ? 'text-end' : ''} style={{ cursor: 'pointer', whiteSpace: 'nowrap' }} onClick={() => setSortKey(key)}>
                    {label}{sort.key === key ? (sort.dir > 0 ? ' ▲' : ' ▼') : ''}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sorted.map((r, i) => {
                const bad = (r.errorPct != null && r.errorPct > 5) || (r.p95Ms != null && r.p95Ms > 1000);
                const warn = !bad && ((r.errorPct != null && r.errorPct > 1) || (r.p95Ms != null && r.p95Ms > 300));
                return (
                  <tr key={i}>
                    <td><span className="badge bg-light text-dark border">{r.method}</span></td>
                    <td className="small font-monospace">{r.route}</td>
                    <td className="text-end small">{r.callsPerSec != null ? r.callsPerSec.toFixed(2) : '—'}</td>
                    <td className="text-end small">{fmtLatency(r.p50Ms)}</td>
                    <td className="text-end small" style={{ color: bad ? '#d64545' : warn ? '#c9820a' : 'inherit', fontWeight: bad || warn ? 600 : 400 }}>{fmtLatency(r.p95Ms)}</td>
                    <td className="text-end small">
                      {r.errorPct != null
                        ? <span className={`badge ${r.errorPct > 5 ? 'bg-danger' : r.errorPct > 1 ? 'bg-warning text-dark' : 'bg-light text-muted'}`}>{fmtPct1(r.errorPct)}</span>
                        : '—'}
                    </td>
                    {showCpu && <td className="text-end small">{fmtLatency(r.cpuMs)}</td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

/** Real per-endpoint latency/error/CPU, read from Prometheus on load (see
 *  PrometheusMetricsService) — a separate, slightly slower call than the main dashboard payload,
 *  so it's fetched independently and just doesn't render until it lands. */
const ApiPerformanceSection = () => {
  const [data, setData] = useState(null);
  useEffect(() => {
    axios.get('/api/admin/ops-dashboard/api-metrics', authHeaders())
      .then((res) => setData(res.data))
      .catch(() => setData(null));
  }, []);
  if (!data || (!data.javaEndpoints?.length && !data.workflowEndpoints?.length)) return null;
  return (
    <>
      <div className="d-flex align-items-center justify-content-between mb-2">
        <div className="fw-bold small text-uppercase text-muted">API performance</div>
        <a className="small" href="/grafana/d/api-performance/api-performance" target="_blank" rel="noopener noreferrer">Open in Grafana for deeper analysis ↗</a>
      </div>
      <div className="row g-2 mb-3">
        <div className="col-12 col-md-6"><ApiMeterCard name="Java backend" color="#4F7DFF" {...data.javaMeters} /></div>
        <div className="col-12 col-md-6"><ApiMeterCard name="WorkFlow" color="#8A3E73" {...data.workflowMeters} /></div>
      </div>
      <ApiEndpointTable title="Java backend — by endpoint" rows={data.javaEndpoints} showCpu />
      <ApiEndpointTable title="WorkFlow — by endpoint" rows={data.workflowEndpoints} showCpu={false} />
    </>
  );
};

const StuckPanel = ({ panel }) => {
  const [open, setOpen] = useState(false);
  if (!panel) return null;
  const { title, count, items } = panel;
  return (
    <div className="card border-0 shadow-sm mb-3">
      <div className="card-body">
        <div className="d-flex align-items-center justify-content-between" style={{ cursor: count > 0 ? 'pointer' : 'default' }}
          onClick={() => count > 0 && setOpen((o) => !o)}>
          <div className="d-flex align-items-center">
            <span className={`badge rounded-pill me-2 ${count === 0 ? 'bg-success' : 'bg-warning text-dark'}`} style={{ minWidth: 28 }}>{count}</span>
            <span className="fw-semibold small">{title}</span>
          </div>
          {count > 0 && <span className="text-muted small">{open ? 'Hide' : 'Show'}</span>}
        </div>
        {open && count > 0 && (
          <div className="table-responsive mt-3">
            <table className="table table-sm table-hover align-middle mb-0">
              <tbody>
                {items.map((it, i) => (
                  <tr key={i}>
                    <td className="fw-semibold small">{it.label}</td>
                    <td className="text-muted small">{it.detail}</td>
                    <td className="text-end small" style={{ whiteSpace: 'nowrap' }}>
                      {it.overdue && <span className="badge bg-danger me-2">Overdue</span>}
                      {it.age}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

function ageBucket(ageStr) {
  // ageStr looks like "3 days ago" / "6 hours ago" / "1 day ago" / "12 min ago"
  if (/min ago|hour[s]? ago/.test(ageStr)) return '< 1 day';
  const days = parseInt(ageStr, 10) || 0;
  if (days <= 1) return '< 1 day';
  if (days <= 3) return '1-3 days';
  if (days <= 7) return '3-7 days';
  return '7+ days';
}
const BUCKET_ORDER = ['< 1 day', '1-3 days', '3-7 days', '7+ days'];
const BUCKET_COLOR = { '< 1 day': '#1f9d55', '1-3 days': '#c9820a', '3-7 days': '#d68a1e', '7+ days': '#d64545' };

/** Age-bucket bar chart, reused across every stuck-work panel that has items with an `age`
 *  string — same shape of question each time ("how long has this been sitting?"), so one chart. */
const AgeChart = ({ title, items }) => {
  const chartData = useMemo(() => {
    const counts = Object.fromEntries(BUCKET_ORDER.map((b) => [b, 0]));
    (items || []).forEach((it) => { counts[ageBucket(it.age)] += 1; });
    return BUCKET_ORDER.map((b) => ({ bucket: b, count: counts[b] }));
  }, [items]);
  if (!chartData.some((b) => b.count > 0)) return null;
  return (
    <div className="card border-0 shadow-sm mb-3">
      <div className="card-body">
        <div className="fw-semibold small mb-2">{title}</div>
        <ResponsiveContainer width="100%" height={140}>
          <BarChart data={chartData} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="bucket" tick={{ fontSize: 12 }} />
            <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
            <Tooltip />
            <Bar dataKey="count" radius={[4, 4, 0, 0]}>
              {chartData.map((b) => <Cell key={b.bucket} fill={BUCKET_COLOR[b.bucket]} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};

/** One panel plus its own "how long has this been waiting" chart, in that order — the chart
 *  reads naturally as "here's the shape of what's above". */
const PanelWithChart = ({ panel, chartTitle }) => (
  <>
    <StuckPanel panel={panel} />
    {panel && <AgeChart title={chartTitle} items={panel.items} />}
  </>
);

const fmtMs = (ms) => (ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`);

/** Sits in the same row as the status/gauge tiles — a stat card for the ASN API's own speed,
 *  not a state. Click to expand the chart + per-attempt list below the whole tile row. */
const AsnTimingTile = ({ points, open, onToggle }) => {
  const has = points && points.length > 0;
  const avg = has ? Math.round(points.reduce((s, p) => s + p.durationMs, 0) / points.length) : null;
  return (
    <div
      className="card border-0 shadow-sm h-100"
      style={{ borderLeft: `4px solid ${has ? '#4F7DFF' : '#999'}`, cursor: has ? 'pointer' : 'default' }}
      onClick={() => has && onToggle()}
    >
      <div className="card-body py-3">
        <div className="d-flex align-items-center justify-content-between mb-1">
          <span className="fw-semibold small">ASN API speed</span>
          {has && <span className="text-muted small">{open ? 'Hide' : 'Show'} each</span>}
        </div>
        {has ? (
          <>
            <div className="fw-bold" style={{ fontSize: 20, color: '#4F7DFF' }}>{fmtMs(avg)} <span className="text-muted fw-normal small">average</span></div>
            <div className="text-muted small">{points.length} submission{points.length === 1 ? '' : 's'} tracked, last 7 days</div>
          </>
        ) : (
          <div className="text-muted small">No ASN submissions tracked yet</div>
        )}
      </div>
    </div>
  );
};

/** How long the ASN API actually took to run, most recent attempts in order — real captured
 *  timing (AsnServiceImpl.createAsn, start to finish), not a synthetic metric. Dots are colored
 *  red for a failed attempt so a slow failure stands out from a slow success. */
const AsnTimingDetail = ({ points }) => {
  const chartData = points.map((p, i) => ({ ...p, idx: i }));
  return (
    <div className="card border-0 shadow-sm mb-4">
      <div className="card-body">
        <div className="fw-semibold small mb-2">How long the ASN API took, most recent submissions</div>
        <ResponsiveContainer width="100%" height={160}>
          <LineChart data={chartData} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="idx" tick={false} label={{ value: 'oldest → newest', position: 'insideBottom', offset: -2, fontSize: 11, fill: '#888' }} />
            <YAxis tickFormatter={fmtMs} tick={{ fontSize: 12 }} width={50} />
            <Tooltip formatter={(v) => fmtMs(v)} labelFormatter={(_, p) => p?.[0]?.payload?.label || ''} />
            <Line
              type="monotone" dataKey="durationMs" stroke="#4F7DFF" strokeWidth={2}
              dot={(props) => {
                const { cx, cy, payload, key } = props;
                return <Dot key={key} cx={cx} cy={cy} r={4} fill={payload.success ? '#4F7DFF' : '#d64545'} stroke="none" />;
              }}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
        <div className="table-responsive mt-2">
          <table className="table table-sm table-hover align-middle mb-0">
            <thead><tr className="text-muted small"><th>When</th><th>Result</th><th className="text-end">Took</th></tr></thead>
            <tbody>
              {[...points].reverse().map((p, i) => (
                <tr key={i}>
                  <td className="small">{p.label}</td>
                  <td className="small">{p.success ? <span className="badge bg-success">Succeeded</span> : <span className="badge bg-danger">Failed</span>}</td>
                  <td className="text-end small fw-semibold">{fmtMs(p.durationMs)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

const AdminOpsDashboard = ({ onBack }) => {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [asnTimingOpen, setAsnTimingOpen] = useState(false);
  const [tab, setTab] = useState('overview');

  const stuckCount = data ? [data.pendingApprovals, data.stalledOnboarding, data.stuckServiceEntrySheets, data.sapPoUploadFailures, data.asnSubmissionFailures, data.emailFailures].reduce((n, p) => n + (p?.count || 0), 0) : 0;

  const load = useCallback((silent) => {
    if (!silent) setLoading(true); else setRefreshing(true);
    axios.get('/api/admin/ops-dashboard', authHeaders())
      .then((res) => { setData(res.data); setError(''); })
      .catch((err) => setError(err.response?.data?.message || 'Could not load the dashboard.'))
      .finally(() => { setLoading(false); setRefreshing(false); });
  }, []);

  useEffect(() => { load(false); }, [load]);

  if (loading) return <div className="screen fade-in-slide"><PageHeader onBack={onBack} title="Operations Dashboard" /><div className="text-muted small">Loading…</div></div>;

  return (
    <div className="screen fade-in-slide">
      <PageHeader
        onBack={onBack}
        title="Operations Dashboard"
        subtitle="Is everything working, is anything stuck, and what needs attention — in plain words, updated live."
        actions={<button className="btn btn-outline-secondary btn-sm" disabled={refreshing} onClick={() => load(true)}>{refreshing ? 'Refreshing…' : 'Refresh'}</button>}
      />

      {error && <div className="alert alert-danger py-2 small">{error}</div>}
      {!data ? null : (
        <>
          <ul className="nav nav-tabs mb-4">
            {[
              ['overview', 'Overview'],
              ['infrastructure', 'Infrastructure'],
              ['api', 'API performance'],
              ['stuck', `Stuck work${stuckCount ? ` (${stuckCount})` : ''}`],
            ].map(([key, label]) => (
              <li className="nav-item" key={key}>
                <button type="button" className={`nav-link ${tab === key ? 'active' : ''}`} onClick={() => setTab(key)}>{label}</button>
              </li>
            ))}
          </ul>

          {tab === 'overview' && (
            <>
          <div className="fw-bold small text-uppercase text-muted mb-2">System status</div>
              <div className="row g-2 mb-4">
                {data.statusTiles.map((t) => (
                  <div className="col-12 col-md-6 col-lg-4" key={t.name}><StatusTile {...t} /></div>
                ))}
                <div className="col-12 col-md-6 col-lg-4">
                  <GaugeTile name="Server — CPU" status={data.serverHealth.cpuStatus} message={data.serverHealth.cpuMessage} pct={data.serverHealth.cpuPct} />
                </div>
                <div className="col-12 col-md-6 col-lg-4">
                  <GaugeTile name="Server — Memory" status={data.serverHealth.ramStatus} message={data.serverHealth.ramMessage} pct={data.serverHealth.ramUsedPct} />
                </div>
                <div className="col-12 col-md-6 col-lg-4">
                  <GaugeTile name="Server — Disk space" status={data.serverHealth.diskStatus} message={data.serverHealth.diskMessage} pct={data.serverHealth.diskUsedPct} />
                </div>
                <div className="col-12 col-md-6 col-lg-4">
                  <AsnTimingTile points={data.asnTiming} open={asnTimingOpen} onToggle={() => setAsnTimingOpen((o) => !o)} />
                </div>
              </div>

              {asnTimingOpen && data.asnTiming?.length > 0 && <AsnTimingDetail points={data.asnTiming} />}

          <ServerTrendChart points={data.serverHealthTrend} />
            </>
          )}

          {tab === 'infrastructure' && (
            <>
          <DiskUsageCard
            totalGb={data.serverHealth.diskTotalGb}
            usedGb={data.serverHealth.diskUsedGb}
            freeGb={data.serverHealth.diskFreeGb}
            categories={data.diskBreakdown}
            appCategories={data.appDiskBreakdown}
          />
          <ServiceResourceCard services={data.serviceResources} />

            </>
          )}

          {tab === 'api' && <ApiPerformanceSection />}

          {tab === 'stuck' && (
            <>
          <PanelWithChart panel={data.pendingApprovals} chartTitle="Pending approvals, by how long they've waited" />
          <PanelWithChart panel={data.stalledOnboarding} chartTitle="Stalled onboarding, by how long since it was touched" />
          <PanelWithChart panel={data.stuckServiceEntrySheets} chartTitle="Stuck service entry sheets, by how long they've waited" />
          <PanelWithChart panel={data.sapPoUploadFailures} chartTitle="Failed SAP PO uploads, by how long ago" />
          <PanelWithChart panel={data.asnSubmissionFailures} chartTitle="ASN submission issues, by how long ago" />
          <PanelWithChart panel={data.emailFailures} chartTitle="Failed emails, by how long ago" />
            </>
          )}
        </>
      )}
    </div>
  );
};

export default AdminOpsDashboard;
