import React, { useEffect, useState } from 'react';
import axios from 'axios';
import FormField from '../common/FormField';
import { errText } from '../../utils/portalApi';

/** Material step: which entries of which hierarchies this material belongs to. */
export function HierarchyStep({ data, onChange, disabled }) {
  const [all, setAll] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { axios.get('/api/material-hierarchies').then((r) => setAll(r.data.hierarchies)).catch((e) => setError(errText(e, 'The hierarchies could not be loaded.'))); }, []);

  if (error) return <div className="alert alert-danger py-2 small">{error}</div>;
  if (!all) return <div className="text-muted small">Loading…</div>;
  if (all.length === 0) return <div className="text-muted small">No hierarchies have been set up yet. An administrator adds them under Materials → Hierarchies. This step can be submitted without one.</div>;

  // Hierarchies required on every material always show, ready to be filled in.
  const saved = data.assignments || [];
  const rows = [...saved, ...all.filter((h) => h.mandatory && !saved.some((a) => a.hierarchy_id === h.id)).map((h) => ({ hierarchy_id: h.id, path: [] }))];
  const update = (next) => onChange({ ...data, assignments: next });
  const replace = (i, a) => update(rows.map((x, j) => (j === i ? a : x)));

  return (
    <div>
      <p className="text-muted small">Place the material in each hierarchy that applies, down to the last level.</p>
      {rows.map((a, i) => {
        const h = all.find((x) => x.id === a.hierarchy_id);
        const steps = [];
        let nodes = h?.nodes || [];
        for (let d = 0; nodes.length > 0; d += 1) {
          const current = nodes;
          steps.push({ d, options: current.map((n) => [n.id, n.name]) });
          const chosen = current.find((n) => n.id === a.path[d]);
          if (!chosen) break;
          nodes = chosen.children;
        }
        return (
          <div key={h ? h.id : `new${i}`} className="border rounded-3 p-3 mb-3">
            <div className="d-flex gap-2 align-items-end mb-2">
              <FormField col="flex-grow-1" label="Hierarchy" required={h?.mandatory} value={a.hierarchy_id} disabled={disabled || h?.mandatory}
                options={all.filter((x) => x.id === a.hierarchy_id || !rows.some((r) => r.hierarchy_id === x.id)).map((x) => [x.id, `${x.channel} · ${x.name}`])}
                onChange={(v) => replace(i, { hierarchy_id: Number(v) || '', path: [] })} />
              {!disabled && !h?.mandatory && <button type="button" className="btn btn-outline-danger btn-sm" onClick={() => update(rows.filter((_, j) => j !== i))}>Remove</button>}
            </div>
            <div className="row g-3">
              {steps.map(({ d, options }) => (
                <FormField key={d} col="col-md-3" label={h.levels[d].name} sap={h.levels[d].charac} value={a.path[d]} options={options} disabled={disabled} onChange={(v) => replace(i, { ...a, path: [...a.path.slice(0, d), ...(v ? [v] : [])] })} />
              ))}
            </div>
          </div>
        );
      })}
      {!disabled && rows.length < all.length && rows.every((r) => r.hierarchy_id) && (
        <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => update([...rows, { hierarchy_id: '', path: [] }])}>+ Add hierarchy</button>
      )}
    </div>
  );
}

const whole = (v) => /^[1-9]\d{0,6}$/.test(String(v || ''));
const used = (l) => !!(l.qty || l.pack_material || l.items?.length);

/** Material step: pieces into a box, boxes into a carton, cartons onto a pallet. Empty levels are skipped. */
export function PackingStep({ data, onChange, disabled, baseUnit }) {
  const levels = data.levels || [];
  const unit = baseUnit || 'EA';
  let lower = { name: 'piece', unit };
  let base = 1;
  const calc = levels.map((l) => {
    const c = { lower, total: whole(l.qty) && base ? base * Number(l.qty) : 0 };
    if (used(l)) { lower = { name: l.name.toLowerCase(), unit: l.uom }; base = c.total; }
    return c;
  });
  const set = (i, patch) => onChange({ ...data, levels: levels.map((l, j) => (j === i ? { ...l, ...patch } : l)) });
  const item = (i, k, patch) => set(i, { items: levels[i].items.map((x, j) => (j === k ? { ...x, ...patch } : x)) });
  const plural = (n) => n + (/(x|s|ch)$/.test(n) ? 'es' : 's');
  const chain = levels.map((l, i) => (used(l) && calc[i].total ? `${l.qty} ${calc[i].lower.unit} → 1 ${l.name}` : '')).filter(Boolean).join('   ·   ');

  return (
    <div>
      <p className="text-muted small">How this material is packed. Leave a level empty to skip it.</p>
      <div className="bg-primary-subtle rounded-3 px-3 py-2 mb-3 small fw-semibold">{chain || 'No packing defined yet.'}</div>
      {levels.map((l, i) => {
        const c = calc[i];
        return (
          <div key={l.name} className="border rounded-3 p-3 mb-3">
            <h6 className="fw-bold">{i + 1}. {l.name}</h6>
            <div className="row g-3">
              <FormField label={`Quantity of ${plural(c.lower.name)} in one ${l.name.toLowerCase()}`} inputMode="numeric" maxLength={7} disabled={disabled} value={l.qty} onChange={(v) => set(i, { qty: v.replace(/\D/g, '') })}
                hint={!used(l) ? 'Not used' : c.total ? `1 ${l.name} = ${l.qty} ${c.lower.unit}${c.lower.unit !== unit ? ` = ${c.total} ${unit}` : ''}` : 'Enter the quantity to see the total.'} />
              <FormField label="Packaging material" sap="MATNR" maxLength={18} upper disabled={disabled} value={l.pack_material} onChange={(v) => set(i, { pack_material: v })} />
              <FormField label="Unit of measure" sap="MEINH" maxLength={3} upper disabled={disabled} value={l.uom} onChange={(v) => set(i, { uom: v })} />
            </div>
            <div className="small fw-semibold text-muted mt-3 mb-1">What else goes into the {l.name.toLowerCase()}</div>
            {l.items.map((x, k) => (
              <div key={k} className="d-flex gap-2 mb-2">
                <input className="form-control form-control-sm" placeholder="Item or SAP material, e.g. user manual" aria-label="Item" maxLength={40} disabled={disabled} value={x.component} onChange={(e) => item(i, k, { component: e.target.value })} />
                <input className="form-control form-control-sm" style={{ maxWidth: 110 }} placeholder="Quantity" aria-label="Quantity" inputMode="decimal" maxLength={10} disabled={disabled} value={x.qty} onChange={(e) => item(i, k, { qty: e.target.value })} />
                <input className="form-control form-control-sm" style={{ maxWidth: 80 }} placeholder="Unit" aria-label="Unit" maxLength={3} disabled={disabled} value={x.unit} onChange={(e) => item(i, k, { unit: e.target.value.toUpperCase() })} />
                {!disabled && <button type="button" className="btn btn-outline-danger btn-sm" aria-label="Remove item" onClick={() => set(i, { items: l.items.filter((_, j) => j !== k) })}><i className="fas fa-times"></i></button>}
              </div>
            ))}
            {!disabled && <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => set(i, { items: [...l.items, { component: '', qty: '1', unit }] })}>+ Add item</button>}
          </div>
        );
      })}
    </div>
  );
}
