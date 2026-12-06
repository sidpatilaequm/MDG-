import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import PageHeader from '../common/PageHeader';
import FormField from '../common/FormField';
import { downloadFile, errText } from '../../utils/portalApi';

const uid = () => `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const START = ['Category', 'Sub category', 'Product group', 'Product line'];
const count = (nodes) => nodes.reduce((n, x) => n + 1 + count(x.children), 0);
const depth = (nodes) => nodes.reduce((d, x) => Math.max(d, 1 + depth(x.children)), 0);
const mapNode = (nodes, id, fn) => nodes.flatMap((n) => (n.id === id ? fn(n) : [{ ...n, children: mapNode(n.children, id, fn) }]));

/** Where administrators keep the material hierarchies: per channel, 4 to 5 named levels, and the tree of values. */
export default function MaterialHierarchies({ onBack }) {
  const [list, setList] = useState(null);
  const [limits, setLimits] = useState({ min: 4, max: 5 });
  const [h, setH] = useState(null); // the hierarchy being edited
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => axios.get('/api/material-hierarchies').then((r) => { setList(r.data.hierarchies); setLimits({ min: r.data.min_levels, max: r.data.max_levels }); }), []);
  useEffect(() => { load().catch((e) => { setList([]); setMsg({ type: 'danger', text: errText(e, 'The hierarchies could not be loaded.') }); }); }, [load]);

  const set = (patch) => setH((x) => ({ ...x, ...patch }));
  const level = (i) => h.levels[i]?.name || `Level ${i + 1}`;
  const setLevel = (i, patch) => set({ levels: h.levels.map((l, j) => (j === i ? { ...l, ...patch } : l)) });
  const resize = (n) => {
    if (depth(h.nodes) > n) { setMsg({ type: 'warning', text: `Delete the ${level(n)} entries first, then reduce the number of levels.` }); return; }
    set({ levels: Array.from({ length: n }, (_, i) => h.levels[i] || { name: '', charac: '' }) });
  };
  const blank = () => ({ id: uid(), name: '', code: '', children: [] });
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await (h.id ? axios.put(`/api/material-hierarchies/${h.id}`, h) : axios.post('/api/material-hierarchies', h));
      await load();
      setH(null);
      setMsg({ type: 'success', text: 'Hierarchy saved.' });
    } catch (err) { setMsg({ type: 'danger', text: errText(err) }); } finally { setBusy(false); window.scrollTo({ top: 0, behavior: 'smooth' }); }
  };
  const remove = async (x) => {
    if (!window.confirm(`Delete ${x.channel} · ${x.name}?`)) return;
    try { await axios.delete(`/api/material-hierarchies/${x.id}`); await load(); setMsg({ type: 'success', text: 'Hierarchy deleted.' }); } catch (err) { setMsg({ type: 'danger', text: errText(err) }); }
  };

  const tree = (nodes, d) => (
    <ul className="list-unstyled mb-0" style={d ? { marginLeft: 18, paddingLeft: 14, borderLeft: '1px solid #dee2e6' } : undefined}>
      {nodes.map((n) => (
        <li key={n.id} className="mt-2">
          <div className="d-flex gap-2 align-items-center flex-wrap">
            <span className="text-muted small" style={{ width: 100 }}>{level(d)}</span>
            <input className="form-control form-control-sm" style={{ width: 210 }} maxLength={40} placeholder="Name" aria-label={`${level(d)} name`} value={n.name} autoFocus={!n.name && !n.code}
              onChange={(e) => set({ nodes: mapNode(h.nodes, n.id, (x) => [{ ...x, name: e.target.value }]) })} />
            <input className="form-control form-control-sm font-monospace" style={{ width: 190 }} maxLength={30} placeholder="SAP value (automatic)" aria-label={`${level(d)} SAP value`} value={n.code}
              onChange={(e) => set({ nodes: mapNode(h.nodes, n.id, (x) => [{ ...x, code: e.target.value.toUpperCase() }]) })} />
            {d + 1 < h.levels.length && <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => set({ nodes: mapNode(h.nodes, n.id, (x) => [{ ...x, children: [...x.children, blank()] }]) })}>+ {level(d + 1)}</button>}
            <button type="button" className="btn btn-outline-danger btn-sm" aria-label={`Delete ${n.name || level(d)}`}
              onClick={() => { const k = count(n.children); if (!k || window.confirm(`${n.name || 'This entry'} has ${k} below it. Delete them all?`)) set({ nodes: mapNode(h.nodes, n.id, () => []) }); }}><i className="fas fa-trash"></i></button>
          </div>
          {n.children.length > 0 && tree(n.children, d + 1)}
        </li>
      ))}
    </ul>
  );

  return (
    <div className="container-fluid py-2 px-3">
      <PageHeader title="Material hierarchies" subtitle="In SAP a hierarchy becomes a class, each level a characteristic and each entry a characteristic value." onBack={h ? () => setH(null) : onBack}
        actions={!h && (
          <div className="d-flex gap-2">
            {list?.length > 0 && <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => downloadFile('/api/material-hierarchies/export', 'material_hierarchies.csv')}><i className="fas fa-download me-1"></i>Export for SAP</button>}
            <button type="button" className="btn btn-primary btn-sm" onClick={() => { setMsg(null); setH({ channel: '', name: '', sap_class: '', class_type: '001', mandatory: false, levels: START.map((name) => ({ name, charac: '' })), nodes: [] }); }}><i className="fas fa-plus me-1"></i>Add hierarchy</button>
          </div>
        )} />
      {msg && <div className={`alert alert-${msg.type} py-2 small`} role="status">{msg.text}</div>}

      {h ? (
        <form className="card border-0 shadow-sm" onSubmit={save} noValidate><div className="card-body">
          <div className="row g-3">
            <FormField label="Channel / department" required maxLength={30} value={h.channel} onChange={(v) => set({ channel: v })} ph="e.g. General trade" hint="Who this hierarchy is kept for." />
            <FormField label="Hierarchy name" required maxLength={40} value={h.name} onChange={(v) => set({ name: v })} ph="e.g. Product category" />
            <FormField label="Required on every material" value={h.mandatory ? 'yes' : 'no'} options={[['no', 'No'], ['yes', 'Yes']]} onChange={(v) => set({ mandatory: v === 'yes' })} />
            <FormField label="SAP class" sap="CLASS" required maxLength={18} upper value={h.sap_class} onChange={(v) => set({ sap_class: v })} ph="e.g. ZPRODCAT_GT" />
            <FormField label="Class type" sap="KLART" required maxLength={3} value={h.class_type} onChange={(v) => set({ class_type: v })} hint="001 = material class" />
            <FormField label="Number of levels" value={h.levels.length} options={Array.from({ length: limits.max - limits.min + 1 }, (_, i) => [limits.min + i, `${limits.min + i} levels`])} onChange={(v) => v && resize(Number(v))} />
          </div>
          <h2 className="h6 fw-bold mt-4">Levels</h2>
          {h.levels.map((l, i) => (
            <div key={i} className="d-flex gap-2 align-items-center mb-2 flex-wrap">
              <span className="text-muted small" style={{ width: 100 }}>Level {i + 1}</span>
              <input className="form-control form-control-sm" style={{ width: 210 }} maxLength={30} placeholder="Level name" aria-label={`Level ${i + 1} name`} value={l.name} onChange={(e) => setLevel(i, { name: e.target.value })} />
              <input className="form-control form-control-sm font-monospace" style={{ width: 260 }} maxLength={30} placeholder="SAP characteristic (automatic)" aria-label={`Level ${i + 1} SAP characteristic`} value={l.charac} onChange={(e) => setLevel(i, { charac: e.target.value.toUpperCase() })} />
            </div>
          ))}
          <h2 className="h6 fw-bold mt-4">Values</h2>
          <p className="text-muted small mb-1">A material is classified down to the last entry of a branch.</p>
          <div className="table-responsive">{tree(h.nodes, 0)}</div>
          <button type="button" className="btn btn-outline-primary btn-sm mt-3" onClick={() => set({ nodes: [...h.nodes, blank()] })}>+ Add {level(0)}</button>
          <div className="d-flex justify-content-end gap-2 mt-4">
            <button type="button" className="btn btn-light btn-sm border" onClick={() => setH(null)}>Cancel</button>
            <button type="submit" className="btn btn-primary btn-sm px-4" disabled={busy}>Save hierarchy</button>
          </div>
        </div></form>
      ) : (
        <div className="card border-0 shadow-sm">
          {list === null ? <div className="text-center text-muted small py-4">Loading…</div> : list.length === 0 ? <div className="text-center text-muted small py-4">No hierarchies yet. Add the first one.</div> : (
            <div className="table-responsive">
              <table className="table align-middle small mb-0">
                <thead className="table-light"><tr><th>Channel / department</th><th>Hierarchy</th><th>SAP class</th><th>Levels</th><th className="text-end">Entries</th><th>Required</th><th className="text-end">Used on</th><th></th></tr></thead>
                <tbody>
                  {list.map((x) => (
                    <tr key={x.id}>
                      <td><b>{x.channel}</b></td><td>{x.name}</td><td className="font-monospace">{x.sap_class} · {x.class_type}</td><td>{x.levels.map((l) => l.name).join(' › ')}</td>
                      <td className="text-end">{count(x.nodes)}</td><td>{x.mandatory ? 'Yes' : 'No'}</td><td className="text-end">{x.used_on}</td>
                      <td className="text-end text-nowrap">
                        <button type="button" className="btn btn-outline-secondary btn-sm me-1" onClick={() => { setMsg(null); setH(structuredClone(x)); }}>Edit</button>
                        <button type="button" className="btn btn-outline-danger btn-sm" onClick={() => remove(x)}>Delete</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
