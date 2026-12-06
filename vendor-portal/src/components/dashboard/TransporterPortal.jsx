import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import FormField from '../common/FormField';
import { useAuth } from '../../context/AuthContext';
import { errText } from '../../utils/portalApi';

const today = () => new Date().toLocaleDateString('en-CA');
const same = (x) => [x, x];
const BODIES = ['Closed body', 'Open body', 'Container', 'Trailer', 'Tempo / LCV'].map(same);
const BASES = ['Per trip', 'Per tonne', 'Per kg', 'Per km'].map(same);
const STATUS = { approved: ['success', 'Approved'], rejected: ['danger', 'Rejected'], pending: ['warning', 'Awaiting approval'] };

const SECTIONS = {
  loads: {
    nav: 'Truck loads', title: 'Define a truck load', add: 'Add truck load', empty: 'No truck loads defined yet.',
    lead: 'The truck sizes you operate. Availability and freight rates are given for these.',
    fields: [
      { k: 'name', label: 'Truck load name', required: true, maxLength: 40, ph: 'e.g. 16 MT closed body' },
      { k: 'body', label: 'Body type', required: true, options: BODIES },
      { k: 'capacity_mt', label: 'Capacity (tonnes)', required: true, inputMode: 'decimal' },
      { k: 'volume_cbm', label: 'Volume (cubic metres)', inputMode: 'decimal' },
      { k: 'length_ft', label: 'Length (feet)', inputMode: 'decimal' },
    ],
    cols: [['Truck load', (x) => x.name], ['Body', (x) => x.body], ['Capacity (t)', (x) => x.capacity_mt], ['Volume (m³)', (x) => x.volume_cbm ?? '—'], ['Length (ft)', (x) => x.length_ft ?? '—']],
  },
  availability: {
    nav: 'Truck availability', title: 'Offer trucks', add: 'Add availability', empty: 'No trucks offered yet.',
    lead: 'How many trucks of each load you can provide, from where and for which dates.',
    fields: [
      { k: 'load_name', label: 'Truck load', required: true, options: 'loads' },
      { k: 'truck_count', label: 'Trucks available', required: true, inputMode: 'numeric', maxLength: 3 },
      { k: 'from_pin', label: 'Base location PIN', required: true, inputMode: 'numeric', maxLength: 6 },
      { k: 'date_from', label: 'Available from', required: true, type: 'date' },
      { k: 'date_to', label: 'Available until', required: true, type: 'date' },
      { k: 'reg_nos', label: 'Registration numbers', maxLength: 200, ph: 'Optional, separated by commas' },
    ],
    cols: [['Truck load', (x) => x.load_name], ['Trucks', (x) => x.truck_count], ['Base PIN', (x) => x.from_pin], ['From', (x) => x.date_from], ['Until', (x) => x.date_to], ['Registration numbers', (x) => x.reg_nos || '—']],
  },
  rates: {
    nav: 'Freight rates', title: 'Submit a freight rate', add: 'Submit for approval', empty: 'No freight rates submitted yet.',
    lead: 'Your rate by destination PIN range and truck load. It applies once it has been approved.',
    fields: [
      { k: 'pin_from', label: 'Destination PIN from', required: true, inputMode: 'numeric', maxLength: 6 },
      { k: 'pin_to', label: 'Destination PIN to', required: true, inputMode: 'numeric', maxLength: 6 },
      { k: 'truck_load', label: 'Truck load', required: true, options: 'loads' },
      { k: 'basis', label: 'Rate basis', required: true, options: BASES },
      { k: 'rate', label: 'Rate (INR)', required: true, inputMode: 'decimal', maxLength: 12 },
      { k: 'valid_from', label: 'Valid from', required: true, type: 'date' },
      { k: 'valid_to', label: 'Valid until', required: true, type: 'date' },
    ],
    cols: [['Destination PIN', (x) => `${x.pin_from} – ${x.pin_to}`], ['Truck load', (x) => x.truck_load], ['Rate', (x) => `₹${x.rate} · ${x.basis}`], ['Valid', (x) => `${x.valid_from} to ${x.valid_to}`],
      ['Status', (x) => <><span className={`badge bg-${STATUS[x.approval][0]}-subtle text-${STATUS[x.approval][0]}-emphasis`}>{STATUS[x.approval][1]}</span>{x.reject_reason && <div className="text-muted small">{x.reject_reason}</div>}</>]],
  },
};

/** What a transporter sees after signing in: their own truck loads, availability and freight rates. */
export default function TransporterPortal({ me }) {
  const { logout } = useAuth();
  const [data, setData] = useState({ loads: [], availability: [], rates: [] });
  const [tab, setTab] = useState('loads');
  const [draft, setDraft] = useState({});
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);

  const load = useCallback(async () => {
    const keys = Object.keys(SECTIONS);
    const res = await Promise.all(keys.map((k) => axios.get(`/api/transport/my/${k}`)));
    setData(Object.fromEntries(keys.map((k, i) => [k, res[i].data])));
  }, []);
  useEffect(() => {
    load().catch((e) => setMsg({ type: 'danger', text: errText(e, 'Your data could not be loaded. Please reload the page.') })).finally(() => setReady(true));
  }, [load]);

  const S = SECTIONS[tab];
  const go = (t) => { setTab(t); setDraft({}); setMsg(null); };
  const run = async (action, ok) => {
    setBusy(true);
    try { await action(); await load(); setMsg({ type: 'success', text: ok }); return true; } catch (e) { setMsg({ type: 'danger', text: errText(e) }); return false; } finally { setBusy(false); }
  };
  const add = async (e) => {
    e.preventDefault();
    const missing = S.fields.find((f) => f.required && !String(draft[f.k] ?? '').trim());
    if (missing) { setMsg({ type: 'danger', text: `${missing.label} is required.` }); return; }
    if (await run(() => axios.post(`/api/transport/my/${tab}`, draft), tab === 'rates' ? 'Submitted for approval.' : 'Saved.')) setDraft({});
  };
  const remove = (x) => {
    if (window.confirm(tab === 'rates' ? 'Withdraw this rate?' : 'Delete this entry?')) run(() => axios.delete(`/api/transport/my/${tab}/${x.id}`), 'Removed.');
  };
  const loads = data.loads.map((x) => same(x.name));
  const blocked = tab !== 'loads' && loads.length === 0;

  return (
    <div className="min-vh-100" style={{ background: '#F4F6F8' }}>
      <div className="container py-4" style={{ maxWidth: 1140 }}>
        <div className="d-flex justify-content-between align-items-start flex-wrap gap-2 mb-3">
          <div>
            <h1 className="h4 fw-bold mb-0">{me.name}</h1>
            <div className="text-muted small">Transporter portal · {me.email}{me.sap_vendor ? ` · Vendor ${me.sap_vendor}` : ''}</div>
          </div>
          <button type="button" className="btn btn-outline-secondary btn-sm" onClick={logout}><i className="fas fa-sign-out-alt me-1"></i>Sign out</button>
        </div>
        <ul className="nav nav-pills mb-3 gap-1">
          {Object.entries(SECTIONS).map(([k, s]) => (
            <li key={k} className="nav-item"><button type="button" className={`nav-link ${tab === k ? 'active' : 'bg-white text-dark border'}`} onClick={() => go(k)}>{s.nav} ({data[k].length})</button></li>
          ))}
        </ul>
        {msg && <div className={`alert alert-${msg.type} py-2 small`} role="status">{msg.text}</div>}
        <div className="card border-0 shadow-sm mb-3"><div className="card-body">
          <h2 className="h6 fw-bold mb-1">{S.title}</h2>
          <p className="text-muted small">{S.lead}</p>
          {!ready ? <span className="text-muted small">Loading…</span> : blocked ? (
            <p className="small mb-0">Define at least one truck load first. <button type="button" className="btn btn-link btn-sm p-0 align-baseline" onClick={() => go('loads')}>Go to truck loads</button></p>
          ) : (
            <form onSubmit={add} noValidate>
              <div className="row g-3">
                {S.fields.map(({ k, options, ...f }) => (
                  <FormField key={tab + k} {...f} options={options === 'loads' ? loads : options} min={f.type === 'date' ? today() : undefined} value={draft[k]} onChange={(v) => setDraft((d) => ({ ...d, [k]: v }))} />
                ))}
              </div>
              <div className="text-end mt-3"><button type="submit" className="btn btn-primary btn-sm px-4" disabled={busy}>{S.add}</button></div>
            </form>
          )}
        </div></div>
        <div className="card border-0 shadow-sm">
          {data[tab].length === 0 ? <div className="text-muted text-center small py-4">{S.empty}</div> : (
            <div className="table-responsive">
              <table className="table align-middle small mb-0">
                <thead className="table-light"><tr>{S.cols.map(([h]) => <th key={h}>{h}</th>)}<th></th></tr></thead>
                <tbody>
                  {data[tab].map((x) => (
                    <tr key={x.id}>
                      {S.cols.map(([h, f]) => <td key={h}>{f(x)}</td>)}
                      <td className="text-end">{x.approval !== 'approved' && <button type="button" className="btn btn-outline-danger btn-sm" disabled={busy} onClick={() => remove(x)}>{tab === 'rates' ? 'Withdraw' : 'Delete'}</button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
