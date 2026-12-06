import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import PageHeader from '../common/PageHeader';
import FormField from '../common/FormField';
import { downloadFile, errText } from '../../utils/portalApi';

const API = '/api/transport';
const codes = (list) => (list || []).map((x) => [x.code, x.name]);
const PINS = /^[1-9]\d{5}$/;

/** Administrator side: PIN codes, transporters and their logins, freight rate approval, offered trucks, sales areas. */
export default function TransportMaster({ onBack }) {
  const [tab, setTab] = useState('transporters');
  const [rows, setRows] = useState(null);
  const [pick, setPick] = useState(null);
  const [edit, setEdit] = useState(null); // { isNew, id, obj }
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { axios.get('/api/customer-master/meta').then((r) => setPick(r.data.picklists)).catch(() => {}); }, []);

  const states = codes(pick?.states);
  const stateName = (c) => (states.find((s) => s[0] === c) || [])[1] || c;
  const L = (k) => codes(pick?.[k]);

  const TABS = {
    transporters: {
      nav: 'Transporters', add: 'Add transporter', lead: 'The PIN codes a transporter serves decide which customers it is assigned to. 1 is the first choice when several serve a PIN.',
      blank: { priority: 1, partner_function: 'SP', portal_access: 'yes' },
      toForm: (x) => ({ ...x, portal_access: x.portal_access ? 'yes' : 'no' }),
      save: (e) => { const b = { ...e.obj, portal_access: e.obj.portal_access !== 'no' }; return e.isNew ? axios.post(`${API}/transporters`, b) : axios.put(`${API}/transporters/${e.id}`, b); },
      del: (x) => `${API}/transporters/${x.id}`, label: (x) => x.name,
      fields: [
        { k: 'name', label: 'Transporter name', sap: 'NAME1', required: true, maxLength: 40 },
        { k: 'sap_vendor', label: 'SAP vendor number', sap: 'LIFNR', maxLength: 10, upper: true },
        { k: 'gstin', label: 'GSTIN', sap: 'STCD3', maxLength: 15, upper: true },
        { k: 'contact_person', label: 'Contact person', maxLength: 40 },
        { k: 'mobile', label: 'Mobile', maxLength: 15 },
        { k: 'email', label: 'Email (portal login)', required: true, maxLength: 241, type: 'email' },
        { k: 'pin_ranges', label: 'PIN codes served', required: true, col: 'col-12', ph: '560001-560110, 411001', hint: 'PIN codes or ranges, separated by commas.' },
        { k: 'priority', label: 'Priority', options: [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => [n, n]) },
        { k: 'partner_function', label: 'Partner function', sap: 'PARVW', required: true, maxLength: 2, upper: true },
        { k: 'portal_access', label: 'Transporter portal login', options: [['yes', 'Allowed'], ['no', 'Switched off']] },
      ],
      cols: [['Transporter', (x) => <><b>{x.name}</b><div className="text-muted">{x.email}</div></>], ['SAP vendor', (x) => x.sap_vendor || '—'], ['PIN codes served', (x) => x.pin_ranges], ['Priority', (x) => x.priority],
        ['Portal login', (x) => (!x.portal_access ? 'Switched off' : x.has_login ? <span className="text-success">Active</span> : <span className="text-danger">No password yet</span>)]],
      actions: (x) => x.portal_access && <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => setPassword(x)}>{x.has_login ? 'Change password' : 'Create login'}</button>,
    },
    rates: {
      nav: 'Freight rates', readOnly: true, lead: 'Transporters submit their rates. A rate counts only after you approve it.', empty: 'No freight rates submitted yet.',
      cols: [['Transporter', (x) => <b>{x.transporter_name}</b>], ['Destination PIN', (x) => `${x.pin_from} – ${x.pin_to}`], ['Truck load', (x) => x.truck_load], ['Rate', (x) => `₹${x.rate} · ${x.basis}`], ['Valid', (x) => `${x.valid_from} to ${x.valid_to}`],
        ['Status', (x) => (x.approval === 'pending' ? <span className="badge bg-warning-subtle text-warning-emphasis">Awaiting approval</span> : <><span className={`badge ${x.approval === 'approved' ? 'bg-success-subtle text-success-emphasis' : 'bg-danger-subtle text-danger-emphasis'}`}>{x.approval === 'approved' ? 'Approved' : 'Rejected'}</span><div className="text-muted">{x.reject_reason || x.decided_by}</div></>)]],
      actions: (x) => x.approval === 'pending' && (
        <>
          <button type="button" className="btn btn-success btn-sm" disabled={busy} onClick={() => run(() => axios.post(`${API}/rates/${x.id}/approve`), 'Rate approved.')}>Approve</button>
          <button type="button" className="btn btn-outline-danger btn-sm" disabled={busy} onClick={() => { const reason = window.prompt('Why is this rate rejected? The transporter sees this.'); if (reason?.trim()) run(() => axios.post(`${API}/rates/${x.id}/reject`, { reason }), 'Rate rejected.'); }}>Reject</button>
        </>
      ),
      extra: <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => downloadFile(`${API}/rates/export`, 'approved_freight_rates.csv')}><i className="fas fa-download me-1"></i>Approved rates (CSV)</button>,
    },
    availability: {
      nav: 'Available trucks', readOnly: true, lead: 'Trucks that transporters are offering now or in the coming days.', empty: 'No trucks offered at the moment.',
      cols: [['Transporter', (x) => <b>{x.transporter_name}</b>], ['Truck load', (x) => `${x.load_name}${x.capacity_mt ? ` (${x.capacity_mt} t, ${x.body})` : ''}`], ['Trucks', (x) => x.truck_count], ['Base PIN', (x) => x.from_pin], ['From', (x) => x.date_from], ['Until', (x) => x.date_to], ['Registration numbers', (x) => x.reg_nos || '—']],
    },
    pins: {
      nav: 'PIN codes', add: 'Add PIN code', empty: 'No PIN codes maintained yet. Customers still get city and state from the built-in India Post list.',
      lead: 'Add a PIN here to give it a transportation zone or a map location. What you enter here wins over the built-in India Post list.',
      blank: {}, save: (e) => axios.put(`${API}/pins/${e.isNew ? e.obj.pin : e.id}`, e.obj), del: (x) => `${API}/pins/${x.pin}`, label: (x) => x.pin, idOf: (x) => x.pin,
      fields: [
        { k: 'pin', label: 'PIN code', sap: 'PSTLZ', required: true, maxLength: 6, inputMode: 'numeric', lockOnEdit: true, hint: 'City, district and state are filled in for you.' },
        { k: 'city', label: 'City', sap: 'ORT01', required: true, maxLength: 40 }, { k: 'district', label: 'District', maxLength: 40 },
        { k: 'region', label: 'State', sap: 'REGIO', required: true, options: states }, { k: 'zone', label: 'Transportation zone', sap: 'LZONE', maxLength: 10, upper: true },
        { k: 'lat', label: 'Latitude', inputMode: 'decimal' }, { k: 'lng', label: 'Longitude', inputMode: 'decimal' },
      ],
      cols: [['PIN', (x) => <b>{x.pin}</b>], ['City', (x) => x.city], ['District', (x) => x.district || '—'], ['State', (x) => stateName(x.region)], ['Zone', (x) => x.zone || '—'],
        ['Map', (x) => (x.lat != null ? <a href={`https://www.google.com/maps/search/?api=1&query=${x.lat},${x.lng}`} target="_blank" rel="noopener noreferrer">Open</a> : '—')],
        ['Transporters', (x) => x.transporters.join(', ') || <span className="text-danger">None</span>]],
    },
    'sales-areas': {
      nav: 'Sales areas', add: 'Add sales area', lead: 'Choosing a sales area on a customer request fills in all the values below.',
      blank: { sort: 0, tax_class: '1' }, toForm: (x) => ({ label: x.label, sort: x.sort, ...x.data }),
      save: (e) => { const { label, sort, ...data } = e.obj; return axios.put(`${API}/sales-areas`, { label, sort, data }); }, del: (x) => `${API}/sales-areas/${x.id}`, label: (x) => x.id,
      fields: [
        { k: 'label', label: 'Name', required: true, maxLength: 120, col: 'col-md-8' }, { k: 'sort', label: 'Order in the list', inputMode: 'numeric', maxLength: 3 },
        { k: 'sales_org', label: 'Sales organisation', sap: 'VKORG', required: true, options: L('sales_orgs'), lockOnEdit: true }, { k: 'dist_channel', label: 'Distribution channel', sap: 'VTWEG', required: true, options: L('dist_channels'), lockOnEdit: true },
        { k: 'division', label: 'Division', sap: 'SPART', required: true, options: L('divisions'), lockOnEdit: true }, { k: 'currency', label: 'Currency', options: L('currencies') },
        { k: 'pricing_proc', label: 'Pricing procedure', options: L('pricing_procs') }, { k: 'del_plant', label: 'Delivering plant', options: L('delivering_plants') },
        { k: 'ship_cond', label: 'Shipping condition', options: L('shipping_conditions') }, { k: 'inco1', label: 'Incoterms', options: L('incoterms') },
        { k: 'sales_pay_terms', label: 'Payment terms (Sales)', options: L('payment_terms') }, { k: 'acct_assign', label: 'Account assignment group', options: L('account_assignment_groups') },
        { k: 'company_code', label: 'Company code', options: L('company_codes') }, { k: 'recon_account', label: 'Reconciliation account', options: L('recon_accounts') },
        { k: 'fin_pay_terms', label: 'Payment terms (Finance)', options: L('payment_terms') }, { k: 'tax_class', label: 'Tax classification', options: [['1', '1 — Liable for tax'], ['0', '0 — Tax exempt']] },
      ],
      cols: [['Sales area', (x) => <b>{x.id}</b>], ['Name', (x) => x.label], ['Company code', (x) => x.data.company_code || '—'], ['Payment terms', (x) => x.data.sales_pay_terms || '—'], ['Currency', (x) => x.data.currency || '—']],
    },
  };
  const T = TABS[tab];
  const idOf = T.idOf || ((x) => x.id);

  const load = useCallback((t) => axios.get(`${API}/${t}`).then((r) => setRows(r.data)), []);
  useEffect(() => {
    let live = true; // a slow answer for a tab that was left must not fill the next one
    axios.get(`${API}/${tab}`).then((r) => live && setRows(r.data))
      .catch((e) => { if (live) { setRows([]); setMsg({ type: 'danger', text: errText(e, 'The list could not be loaded.') }); } });
    return () => { live = false; };
  }, [tab]);
  // Rows are cleared together with the tab: each tab's columns only fit its own rows.
  const go = (t) => { if (t !== tab) { setRows(null); setEdit(null); setMsg(null); setTab(t); } };

  const run = async (action, ok) => {
    setBusy(true);
    try { await action(); await load(tab); setMsg({ type: 'success', text: ok }); return true; } catch (e) { setMsg({ type: 'danger', text: errText(e) }); return false; } finally { setBusy(false); }
  };
  const setPassword = (x) => setEdit({ password: true, id: x.id, name: x.name, email: x.email, obj: {} });
  const change = (k, v) => {
    setEdit((e) => ({ ...e, obj: { ...e.obj, [k]: v } }));
    if (tab === 'pins' && k === 'pin' && PINS.test(v)) {
      axios.get(`/api/customer-master/pincode/${v}`).then(({ data: d }) => setEdit((e) => (e?.obj.pin === v ? { ...e, obj: { ...e.obj, city: d.city, district: d.district, region: d.region, zone: e.obj.zone || d.transport_zone } } : e))).catch(() => {});
    }
  };
  const submit = async (ev) => {
    ev.preventDefault();
    if (edit.password) {
      if (await run(() => axios.post(`${API}/transporters/${edit.id}/password`, edit.obj), `Login saved. ${edit.name} signs in on the normal sign-in page with ${edit.email}.`)) setEdit(null);
      return;
    }
    const missing = T.fields.find((f) => f.required && !String(edit.obj[f.k] ?? '').trim());
    if (missing) { setMsg({ type: 'danger', text: `${missing.label} is required.` }); return; }
    if (await run(() => T.save(edit), 'Saved.')) setEdit(null);
  };

  return (
    <div>
      <PageHeader title="Transport" subtitle="Transporters and their freight rates, PIN codes and sales areas." onBack={onBack}
        actions={<div className="d-flex gap-2">{T.extra}{!T.readOnly && !edit && <button type="button" className="btn btn-primary btn-sm" onClick={() => setEdit({ isNew: true, obj: { ...T.blank } })}><i className="fas fa-plus me-1"></i>{T.add}</button>}</div>} />
      <ul className="nav nav-pills mb-3 gap-1">
        {Object.entries(TABS).map(([k, t]) => <li key={k} className="nav-item"><button type="button" className={`nav-link ${tab === k ? 'active' : 'bg-light text-dark border'}`} onClick={() => go(k)} disabled={busy}>{t.nav}</button></li>)}
      </ul>
      {msg && <div className={`alert alert-${msg.type} py-2 small`} role="status">{msg.text}</div>}

      {edit && (
        <form className="card border-0 shadow-sm mb-3" onSubmit={submit} noValidate><div className="card-body">
          <h2 className="h6 fw-bold">{edit.password ? `Portal login for ${edit.name}` : edit.isNew ? T.add : `Edit ${edit.title}`}</h2>
          <div className="row g-3">
            {edit.password ? (
              <FormField label="New password" type="password" col="col-md-6" required value={edit.obj.password} onChange={(v) => change('password', v)} hint={`At least 10 characters. Give it to the transporter yourself; nothing is emailed. Login: ${edit.email}`} />
            ) : T.fields.map(({ k, lockOnEdit, ...f }) => <FormField key={k} {...f} value={edit.obj[k]} disabled={lockOnEdit && !edit.isNew} onChange={(v) => change(k, v)} />)}
          </div>
          <div className="d-flex justify-content-end gap-2 mt-3">
            <button type="button" className="btn btn-light btn-sm border" onClick={() => setEdit(null)}>Cancel</button>
            <button type="submit" className="btn btn-primary btn-sm px-4" disabled={busy}>Save</button>
          </div>
        </div></form>
      )}

      <div className="card border-0 shadow-sm">
        <div className="card-body py-2 text-muted small border-bottom">{T.lead}</div>
        {rows === null ? <div className="text-muted text-center small py-4">Loading…</div> : rows.length === 0 ? <div className="text-muted text-center small py-4">{T.empty || 'Nothing here yet.'}</div> : (
          <div className="table-responsive">
            <table className="table align-middle small mb-0">
              <thead className="table-light"><tr>{T.cols.map(([h]) => <th key={h}>{h}</th>)}<th></th></tr></thead>
              <tbody>
                {rows.map((x) => (
                  <tr key={idOf(x)}>
                    {T.cols.map(([h, f]) => <td key={h}>{f(x)}</td>)}
                    <td className="text-end"><div className="d-flex gap-1 justify-content-end">
                      {T.actions?.(x)}
                      {!T.readOnly && (
                        <>
                          <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => { setMsg(null); setEdit({ id: idOf(x), title: T.label(x), obj: T.toForm ? T.toForm(x) : { ...x } }); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Edit</button>
                          <button type="button" className="btn btn-outline-danger btn-sm" disabled={busy} onClick={() => { if (window.confirm(`Delete ${T.label(x)}?`)) run(() => axios.delete(T.del(x)), 'Deleted.'); }}>Delete</button>
                        </>
                      )}
                    </div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
