import React, { useState, useEffect, useMemo, useRef } from 'react';
import './DynamicCatalog.css';

const STORE_KEY = 'dynamic-catalog-v4';
const TYPES = { text: 'Text', number: 'Number', list: 'List (multi-select)', option: 'Option (one from list)' };
const GROUPS = ['Pressure cookers', 'Cookware', 'Kitchen appliances', 'Gas stoves', 'Accessories', 'Spares'];
const UOMS = ['EA', 'SET', 'PC', 'BOX', 'KG'];

let uidN = 0;
const uid = (p) => p + '-' + Date.now().toString(36) + '-' + (uidN++).toString(36) + Math.random().toString(36).slice(2, 6);
const clone = (o) => JSON.parse(JSON.stringify(o));

function definingIds(m) {
  return (m.charIds || []).filter((cid) => m.variantChars && m.variantChars[cid] && m.variantChars[cid].length);
}

function skuPart(v) {
  const words = String(v || '').toUpperCase().split(/[\s/-]+/).map((w) => w.replace(/[^A-Z0-9.]/g, '')).filter(Boolean);
  return words.map((w) => (/\d/.test(w) ? w.replace(/\./g, '_') : words.length > 1 ? w[0] : w.slice(0, 5))).join('');
}

function buildVariants(m, chars) {
  if (m.kind !== 'variant') return [];
  const ids = definingIds(m);
  if (!ids.length) return [];
  let combos = [{}];
  ids.forEach((cid) => {
    const next = [];
    combos.forEach((c) => (m.variantChars[cid] || []).forEach((val) => next.push({ ...c, [cid]: val })));
    combos = next;
  });
  const old = new Map((m.variants || []).map((v) => [v.key, v]));
  return combos.map((combo) => {
    const key = ids.map((cid) => cid + '=' + combo[cid]).join('|');
    const prev = old.get(key);
    return prev
      ? { ...prev, combo }
      : {
          key,
          combo,
          active: true,
          sku: (m.number || 'NEW') + '-' + ids.map((cid) => skuPart(combo[cid])).join('-'),
        };
  });
}

function seed() {
  const ch = (id, code, name, type, extra) => ({ id, code, name, type, unit: '', values: [], variantCapable: false, description: '', ...extra });
  const characteristics = [
    ch('c-colour', 'COLOUR', 'Colour', 'option', { values: ['Black', 'Red', 'Silver', 'Blue'], variantCapable: true }),
    ch('c-cap', 'CAPACITY', 'Capacity', 'option', { values: ['2 L', '3 L', '5 L', '7.5 L'], variantCapable: true }),
    ch('c-body', 'BODY_MAT', 'Body material', 'option', { values: ['Aluminium', 'Stainless steel', 'Hard anodised'], variantCapable: true }),
    ch('c-hob', 'HOB_COMPAT', 'Compatible hobs', 'list', { values: ['Gas', 'Induction', 'Ceramic', 'Halogen'] }),
    ch('c-warr', 'WARRANTY', 'Warranty', 'number', { unit: 'months' }),
    ch('c-power', 'POWER', 'Power rating', 'number', { unit: 'W' }),
    ch('c-jars', 'JARS', 'Number of jars', 'option', { values: ['2', '3', '4'], variantCapable: true }),
    ch('c-burners', 'BURNERS', 'Number of burners', 'option', { values: ['2 Burner', '3 Burner', '4 Burner'], variantCapable: true, description: 'Burner configuration for gas stoves' }),
    ch('c-feat', 'FEATURES', 'Key features', 'text', {}),
  ];
  const mk = (o) => ({ values: {}, variantChars: {}, variants: [], ...o });
  const materials = [
    mk({
      id: 'm-pc',
      number: 'PC-1001',
      name: 'Pressure cooker, outer lid',
      group: 'Pressure cookers',
      uom: 'EA',
      kind: 'variant',
      charIds: ['c-cap', 'c-body', 'c-hob', 'c-warr', 'c-feat'],
      values: { 'c-hob': ['Gas', 'Induction'], 'c-warr': 60, 'c-feat': 'Gasket release system, controlled pressure valve' },
      variantChars: { 'c-cap': ['2 L', '3 L', '5 L'], 'c-body': ['Aluminium', 'Stainless steel'] },
    }),
    mk({
      id: 'm-fp',
      number: 'CW-2040',
      name: 'Non-stick fry pan, 24 cm',
      group: 'Cookware',
      uom: 'EA',
      kind: 'single',
      charIds: ['c-colour', 'c-body', 'c-hob', 'c-warr'],
      values: { 'c-colour': 'Black', 'c-body': 'Hard anodised', 'c-hob': ['Gas', 'Induction'], 'c-warr': 12 },
    }),
    mk({
      id: 'm-mg',
      number: 'AP-3075',
      name: 'Mixer grinder, 750 W',
      group: 'Kitchen appliances',
      uom: 'EA',
      kind: 'variant',
      charIds: ['c-colour', 'c-jars', 'c-power', 'c-warr'],
      values: { 'c-power': 750, 'c-warr': 24 },
      variantChars: { 'c-colour': ['Black', 'Red'], 'c-jars': ['3', '4'] },
    }),
    mk({
      id: 'm-ic',
      number: 'AP-3120',
      name: 'Induction cooktop',
      group: 'Kitchen appliances',
      uom: 'EA',
      kind: 'single',
      charIds: ['c-colour', 'c-power', 'c-warr', 'c-feat'],
      values: { 'c-colour': 'Black', 'c-power': 2000, 'c-warr': 12, 'c-feat': 'Auto shut-off, 8 preset menus' },
    }),
    mk({
      id: 'm-tk',
      number: 'CW-2210',
      name: 'Tri-ply kadai with lid',
      group: 'Cookware',
      uom: 'SET',
      kind: 'variant',
      charIds: ['c-cap', 'c-hob', 'c-warr'],
      values: { 'c-hob': ['Gas', 'Induction', 'Ceramic'], 'c-warr': 60 },
      variantChars: { 'c-cap': ['2 L', '3 L'] },
    }),
    mk({
      id: 'm-gs',
      number: 'GS-4010',
      name: 'Smart 3-Burner Gas Stove, Toughened Glass',
      group: 'Gas stoves',
      uom: 'EA',
      kind: 'variant',
      charIds: ['c-colour', 'c-burners', 'c-warr', 'c-feat'],
      values: { 'c-warr': 24, 'c-feat': 'Spill-proof design, tri-pin brass burners, 360-degree swivel inlet' },
      variantChars: { 'c-colour': ['Black', 'Silver'], 'c-burners': ['2 Burner', '3 Burner'] },
    }),
  ];
  materials.forEach((m) => {
    m.variants = buildVariants(m, characteristics);
  });
  const streams = [
    { id: 's-ecom', name: 'E-commerce', description: 'Marketplaces and own web store' },
    { id: 's-mt', name: 'Modern trade', description: 'Large-format retail chains' },
    { id: 's-gt', name: 'General trade / dealers', description: 'Distributor and dealer network' },
    { id: 's-exp', name: 'Exports', description: 'International customers' },
    { id: 's-inst', name: 'Institutional & Corporate', description: 'B2B bulk supply, corporate gifting and hotel/hospitality supply' },
  ];
  const catalogs = [
    { id: 'k-fest', name: 'Festive offers 2026', description: 'Seasonal promotion range', materialIds: ['m-pc', 'm-fp', 'm-mg', 'm-gs'], streamIds: ['s-ecom', 's-mt'] },
    { id: 'k-app', name: 'Kitchen appliances', description: 'Electrical appliances range', materialIds: ['m-mg', 'm-ic'], streamIds: ['s-ecom', 's-mt', 's-gt'] },
    { id: 'k-cw', name: 'Cookware essentials', description: 'Core cookware and pressure cookers', materialIds: ['m-pc', 'm-fp', 'm-tk'], streamIds: ['s-gt', 's-exp'] },
    { id: 'k-smart', name: 'Smart Kitchen & Stoves 2026', description: 'Modern smart gas stoves, cooktops and premium countertop appliances', materialIds: ['m-gs', 'm-ic', 'm-mg'], streamIds: ['s-ecom', 's-mt', 's-inst'] },
  ];
  return { characteristics, materials, catalogs, streams };
}

function loadData() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (
        Array.isArray(parsed?.characteristics) &&
        parsed.characteristics.length >= 8 &&
        Array.isArray(parsed?.catalogs) &&
        parsed.catalogs.length >= 3 &&
        Array.isArray(parsed?.streams) &&
        parsed.streams.length >= 4 &&
        Array.isArray(parsed?.materials) &&
        parsed.materials.length >= 5
      ) {
        return parsed;
      }
    }
  } catch (e) {
    console.error('Failed to load from storage', e);
  }
  const fresh = seed();
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(fresh));
  } catch (e) {}
  return fresh;
}

export default function DynamicCatalog({
  activeTab,
  onTabChange,
  materialsCount,
  materialsContent,
}) {
  const [db, setDb] = useState(() => loadData());
  const [internalTab, setInternalTab] = useState('materials');
  const currentTab = activeTab !== undefined ? activeTab : internalTab;
  const [toastMsg, setToastMsg] = useState(null);

  // Filters
  const [mq, setMq] = useState('');
  const [mkind, setMkind] = useState('');
  const [mcat, setMcat] = useState('');
  const [cq, setCq] = useState('');

  // Modals state
  const [modalCfg, setModalCfg] = useState(null); // { type, data, error, onSave }

  // Save to localStorage whenever db updates
  useEffect(() => {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(db));
    } catch (e) {
      console.error('Failed to save to storage', e);
    }
  }, [db]);

  const showToast = (msg) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 2400);
  };

  const handleTabClick = (tab) => {
    if (onTabChange) onTabChange(tab);
    else setInternalTab(tab);
  };

  // Lookups
  const charById = (id) => db.characteristics.find((c) => c.id === id);
  const matById = (id) => db.materials.find((m) => m.id === id);
  const catById = (id) => db.catalogs.find((c) => c.id === id);
  const streamById = (id) => db.streams.find((s) => s.id === id);
  const catalogsOf = (mid) => db.catalogs.filter((c) => c.materialIds.includes(mid));
  const streamsOfMaterial = (mid) => {
    const ids = new Set();
    catalogsOf(mid).forEach((c) => c.streamIds.forEach((s) => ids.add(s)));
    return [...ids].map(streamById).filter(Boolean);
  };
  const activeVariants = (m) => (m.kind === 'variant' ? (m.variants || []).filter((v) => v.active).length : 0);
  const usageOf = (cid) => db.materials.filter((m) => (m.charIds || []).includes(cid));

  const streamStats = (sid) => {
    const cats = db.catalogs.filter((c) => c.streamIds.includes(sid));
    const mids = new Set();
    cats.forEach((c) => c.materialIds.forEach((m) => mids.add(m)));
    const mats = [...mids].map(matById).filter(Boolean);
    return {
      cats,
      mats,
      skus: mats.reduce((n, m) => n + (m.kind === 'variant' ? activeVariants(m) : 1), 0),
    };
  };

  // Export JSON
  const handleExport = () => {
    const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'catalog-export.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  // Reset Demo Data
  const handleReset = () => {
    if (window.confirm('Replace all catalog data with the demo data?')) {
      const fresh = seed();
      setDb(fresh);
      showToast('Demo data restored');
    }
  };

  // Helper formatting
  const fmtValue = (ch, v) => {
    if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) {
      return <span className="dc-muted">Not set</span>;
    }
    if (Array.isArray(v)) return v.join(', ');
    if (ch && ch.type === 'number' && ch.unit) return `${v} ${ch.unit}`;
    return String(v);
  };

  const attrSummary = (m) => {
    return (m.charIds || [])
      .map((cid) => {
        const ch = charById(cid);
        if (!ch) return null;
        if (m.kind === 'variant' && m.variantChars && m.variantChars[cid]) {
          return (
            <span key={cid} className="me-2">
              <b>{ch.name}:</b> {m.variantChars[cid].join(' / ')}
            </span>
          );
        }
        return (
          <span key={cid} className="me-2">
            <b>{ch.name}:</b> {fmtValue(ch, m.values?.[cid])}
          </span>
        );
      })
      .filter(Boolean);
  };

  // Delete Handlers
  const handleDeleteMaterial = (m) => {
    if (window.confirm(`Delete material ${m.number}? It will be removed from ${catalogsOf(m.id).length} catalog(s).`)) {
      setDb((prev) => ({
        ...prev,
        materials: prev.materials.filter((x) => x.id !== m.id),
        catalogs: prev.catalogs.map((c) => ({
          ...c,
          materialIds: c.materialIds.filter((x) => x !== m.id),
        })),
      }));
      showToast('Material deleted');
    }
  };

  const handleDeleteCharacteristic = (c) => {
    const used = usageOf(c.id);
    if (used.length) {
      alert(`${c.name} is used by ${used.length} material(s): ${used.map((m) => m.number).join(', ')}. Remove it from those materials first.`);
      return;
    }
    if (window.confirm(`Delete characteristic ${c.code}?`)) {
      setDb((prev) => ({
        ...prev,
        characteristics: prev.characteristics.filter((x) => x.id !== c.id),
      }));
      showToast('Characteristic deleted');
    }
  };

  const handleDeleteCatalog = (c) => {
    if (window.confirm(`Delete catalog "${c.name}"? Materials are kept.`)) {
      setDb((prev) => ({
        ...prev,
        catalogs: prev.catalogs.filter((x) => x.id !== c.id),
      }));
      showToast('Catalog deleted');
    }
  };

  const handleDeleteStream = (s) => {
    if (window.confirm(`Delete stream "${s.name}"? Catalogs are kept.`)) {
      setDb((prev) => ({
        ...prev,
        streams: prev.streams.filter((x) => x.id !== s.id),
        catalogs: prev.catalogs.map((c) => ({
          ...c,
          streamIds: c.streamIds.filter((x) => x !== s.id),
        })),
      }));
      showToast('Stream deleted');
    }
  };

  // ============================================================================
  // MODAL FORMS & DETAIL VIEWS
  // ============================================================================

  // Material Detail Modal
  const openMaterialDetail = (m) => {
    setModalCfg({
      type: 'material-detail',
      title: `${m.number} · ${m.name}`,
      wide: true,
      data: m,
    });
  };

  // Material Form Modal
  const openMaterialForm = (m = null) => {
    const d = m
      ? clone(m)
      : {
          id: uid('m'),
          number: '',
          name: '',
          group: GROUPS[0],
          uom: 'EA',
          kind: 'single',
          charIds: [],
          values: {},
          variantChars: {},
          variants: [],
          catalogIds: [],
        };
    if (m) {
      d.catalogIds = db.catalogs.filter((c) => c.materialIds.includes(m.id)).map((c) => c.id);
    }
    setModalCfg({
      type: 'material-form',
      title: m ? `Edit material · ${m.number}` : 'New material',
      wide: true,
      data: d,
      isEdit: !!m,
      error: '',
    });
  };

  // Characteristic Form Modal
  const openCharacteristicForm = (c = null, onCreated = null) => {
    const used = c ? usageOf(c.id).length : 0;
    const d = c
      ? clone(c)
      : {
          id: uid('c'),
          code: '',
          name: '',
          type: 'option',
          unit: '',
          values: [],
          variantCapable: true,
          description: '',
        };
    setModalCfg({
      type: 'char-form',
      title: c ? `Edit characteristic · ${c.code}` : 'New characteristic',
      data: d,
      valuesText: d.values.join('\n'),
      used,
      isEdit: !!c,
      onCreated,
      error: '',
    });
  };

  // Catalog Form Modal
  const openCatalogForm = (c = null) => {
    const d = c
      ? clone(c)
      : {
          id: uid('k'),
          name: '',
          description: '',
          materialIds: [],
          streamIds: [],
        };
    setModalCfg({
      type: 'catalog-form',
      title: c ? `Edit catalog · ${c.name}` : 'New catalog',
      wide: true,
      data: d,
      q: '',
      isEdit: !!c,
      error: '',
    });
  };

  // Catalog View Modal
  const openCatalogView = (c) => {
    setModalCfg({
      type: 'catalog-view',
      title: c.name,
      wide: true,
      data: c,
    });
  };

  // Stream Form Modal
  const openStreamForm = (s = null) => {
    const d = s
      ? clone(s)
      : {
          id: uid('s'),
          name: '',
          description: '',
        };
    const catIds = s ? db.catalogs.filter((c) => c.streamIds.includes(s.id)).map((c) => c.id) : [];
    setModalCfg({
      type: 'stream-form',
      title: s ? `Edit stream · ${s.name}` : 'New stream',
      data: d,
      catIds,
      isEdit: !!s,
      error: '',
    });
  };

  // Stream Preview Modal
  const openStreamPreview = (s) => {
    setModalCfg({
      type: 'stream-preview',
      title: `Listing preview · ${s.name}`,
      wide: true,
      data: s,
    });
  };

  // ============================================================================
  // RENDER TAB VIEWS
  // ============================================================================

  // OVERVIEW TAB
  const renderOverview = () => {
    const variants = db.materials.reduce((n, m) => n + activeVariants(m), 0);
    return (
      <div className="dc-overview">
        <div className="dc-page-head">
          <div>
            <h2>Dynamic catalog</h2>
            <p>Define characteristics once, use them on single or variant articles, group materials into any number of catalogs, and list catalogs to sales streams.</p>
          </div>
          <div className="actions">
            <button className="dc-btn primary" onClick={() => openMaterialForm()}>
              <i className="fas fa-plus"></i> New material
            </button>
          </div>
        </div>

        <div className="dc-stats">
          <div className="dc-stat">
            <div className="n">{db.materials.length}</div>
            <div className="l">Materials</div>
          </div>
          <div className="dc-stat">
            <div className="n">{variants}</div>
            <div className="l">Active variants</div>
          </div>
          <div className="dc-stat">
            <div className="n">{db.characteristics.length}</div>
            <div className="l">Characteristics</div>
          </div>
          <div className="dc-stat">
            <div className="n">{db.catalogs.length}</div>
            <div className="l">Catalogs</div>
          </div>
          <div className="dc-stat">
            <div className="n">{db.streams.length}</div>
            <div className="l">Streams</div>
          </div>
        </div>

        <div className="dc-panel">
          <div className="dc-panel-head">
            <h3>How it fits together</h3>
          </div>
          <div className="dc-panel-body">
            <div className="dc-flow">
              <div className="dc-flow-step">
                <b>1 · Characteristics</b>
                <span>Attributes of type text, number, list (many values) or option (one value).</span>
              </div>
              <div className="dc-flow-step">
                <b>2 · Materials</b>
                <span>Single articles get one value per characteristic; variant articles generate a SKU per combination.</span>
              </div>
              <div className="dc-flow-step">
                <b>3 · Catalogs</b>
                <span>A material can sit in any number of catalogs.</span>
              </div>
              <div className="dc-flow-step">
                <b>4 · Streams</b>
                <span>Catalogs are listed to streams such as e-commerce, modern trade or dealers.</span>
              </div>
            </div>
          </div>
        </div>

        <div className="dc-panel">
          <div className="dc-panel-head">
            <h3>Listing matrix: catalogs by stream</h3>
            <button className="dc-btn small ms-auto" onClick={() => handleTabClick('streams')}>
              Manage streams
            </button>
          </div>
          <div className="dc-panel-body p-0">
            {db.catalogs.length && db.streams.length ? (
              <div className="dc-table-wrap border-0">
                <table className="dc-table dc-matrix">
                  <thead>
                    <tr>
                      <th>Catalog</th>
                      <th>Materials</th>
                      {db.streams.map((s) => (
                        <th key={s.id}>{s.name}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {db.catalogs.map((c) => (
                      <tr key={c.id}>
                        <td>
                          <b>{c.name}</b>
                        </td>
                        <td className="num">{c.materialIds.length}</td>
                        {db.streams.map((s) => (
                          <td key={s.id}>
                            {c.streamIds.includes(s.id) ? <span className="dc-tick">✓</span> : <span className="dc-muted">–</span>}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="dc-empty">Create catalogs and streams to see the listing matrix.</div>
            )}
          </div>
        </div>
      </div>
    );
  };

  // MATERIALS TAB
  const renderMaterials = () => {
    const q = mq.toLowerCase().trim();
    const rows = db.materials.filter((m) => {
      const matchQ =
        !q ||
        (m.number + ' ' + m.name + ' ' + m.group).toLowerCase().includes(q) ||
        (m.variants || []).some((v) => v.sku.toLowerCase().includes(q));
      const matchKind = !mkind || m.kind === mkind;
      const matchCat = !mcat || catById(mcat)?.materialIds.includes(m.id);
      return matchQ && matchKind && matchCat;
    });

    return (
      <div className="dc-materials">
        <div className="dc-page-head">
          <div>
            <h2>Materials</h2>
            <p>Single articles carry one value per characteristic. Variant articles pick variant-defining characteristics and generate one SKU per combination.</p>
          </div>
          <div className="actions">
            <button className="dc-btn primary" onClick={() => openMaterialForm()}>
              <i className="fas fa-plus"></i> New material
            </button>
          </div>
        </div>

        <div className="dc-toolbar">
          <div className="dc-search">
            <i className="fas fa-search"></i>
            <input
              type="search"
              placeholder="Search number, description or SKU"
              value={mq}
              onChange={(e) => setMq(e.target.value)}
            />
          </div>
          <select value={mkind} onChange={(e) => setMkind(e.target.value)}>
            <option value="">All types</option>
            <option value="single">Single articles</option>
            <option value="variant">Variant articles</option>
          </select>
          <select value={mcat} onChange={(e) => setMcat(e.target.value)}>
            <option value="">All catalogs</option>
            {db.catalogs.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="dc-table-wrap">
          <table className="dc-table">
            <thead>
              <tr>
                <th>Material</th>
                <th>Description</th>
                <th>Type</th>
                <th>Group</th>
                <th>Characteristics</th>
                <th>Variants</th>
                <th>Catalogs</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.length ? (
                rows.map((m) => (
                  <tr key={m.id} className="click" onClick={() => openMaterialDetail(m)}>
                    <td className="dc-mono fw-semibold text-primary">{m.number}</td>
                    <td>
                      <b>{m.name}</b>
                    </td>
                    <td>
                      {m.kind === 'variant' ? (
                        <span className="dc-tag orange">Variant article</span>
                      ) : (
                        <span className="dc-tag navy">Single article</span>
                      )}
                    </td>
                    <td>{m.group}</td>
                    <td className="num">{m.charIds?.length || 0}</td>
                    <td className="num">
                      {m.kind === 'variant' ? (
                        <span>
                          {activeVariants(m)} <span className="dc-muted">/ {m.variants?.length || 0}</span>
                        </span>
                      ) : (
                        <span className="dc-muted">–</span>
                      )}
                    </td>
                    <td>
                      {catalogsOf(m.id).length ? (
                        catalogsOf(m.id).map((c) => (
                          <span key={c.id} className="dc-tag teal">
                            {c.name}
                          </span>
                        ))
                      ) : (
                        <span className="dc-muted">None</span>
                      )}
                    </td>
                    <td className="actions" onClick={(e) => e.stopPropagation()}>
                      <button className="dc-icon-btn" title="Edit" onClick={() => openMaterialForm(m)}>
                        <i className="fas fa-edit"></i>
                      </button>
                      <button className="dc-icon-btn danger" title="Delete" onClick={() => handleDeleteMaterial(m)}>
                        <i className="fas fa-trash"></i>
                      </button>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="8" className="dc-empty">
                    No materials match your search or filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  // CHARACTERISTICS TAB
  const renderCharacteristics = () => {
    const q = cq.toLowerCase().trim();
    const rows = db.characteristics.filter((c) => !q || (c.code + ' ' + c.name).toLowerCase().includes(q));

    return (
      <div className="dc-characteristics">
        <div className="dc-page-head">
          <div>
            <h2>Characteristics</h2>
            <p>
              Material attributes. <b>Text</b> and <b>Number</b> take free values; <b>List</b> allows several values from a set;{' '}
              <b>Option</b> allows exactly one. Option and list characteristics can be allowed to define variants.
            </p>
          </div>
          <div className="actions">
            <button className="dc-btn primary" onClick={() => openCharacteristicForm()}>
              <i className="fas fa-plus"></i> New characteristic
            </button>
          </div>
        </div>

        <div className="dc-toolbar">
          <div className="dc-search">
            <i className="fas fa-search"></i>
            <input type="search" placeholder="Search code or name" value={cq} onChange={(e) => setCq(e.target.value)} />
          </div>
        </div>

        <div className="dc-table-wrap">
          <table className="dc-table">
            <thead>
              <tr>
                <th>Code</th>
                <th>Name</th>
                <th>Type</th>
                <th>Allowed values / unit</th>
                <th>Can define variants</th>
                <th>Used in</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.length ? (
                rows.map((c) => (
                  <tr key={c.id}>
                    <td className="dc-mono fw-semibold">{c.code}</td>
                    <td>
                      <b>{c.name}</b>
                      {c.description && <div className="dc-muted" style={{ fontSize: '12px' }}>{c.description}</div>}
                    </td>
                    <td>
                      <span className={`dc-tag t-${c.type}`}>{TYPES[c.type]}</span>
                    </td>
                    <td>
                      {c.type === 'number' ? (
                        c.unit ? c.unit : <span className="dc-muted">No unit</span>
                      ) : c.type === 'text' ? (
                        <span className="dc-muted">Free text</span>
                      ) : (
                        (c.values || []).map((v) => (
                          <span key={v} className="dc-tag">
                            {v}
                          </span>
                        ))
                      )}
                    </td>
                    <td>{c.variantCapable ? <span className="dc-tag orange">Yes</span> : <span className="dc-muted">No</span>}</td>
                    <td className="num">
                      {usageOf(c.id).length} material{usageOf(c.id).length === 1 ? '' : 's'}
                    </td>
                    <td className="actions">
                      <button className="dc-icon-btn" title="Edit" onClick={() => openCharacteristicForm(c)}>
                        <i className="fas fa-edit"></i>
                      </button>
                      <button className="dc-icon-btn danger" title="Delete" onClick={() => handleDeleteCharacteristic(c)}>
                        <i className="fas fa-trash"></i>
                      </button>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="7" className="dc-empty">
                    No characteristics match your search.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  // CATALOGS TAB
  const renderCatalogs = () => {
    return (
      <div className="dc-catalogs">
        <div className="dc-page-head">
          <div>
            <h2>Catalogs</h2>
            <p>Group materials into catalogs. A material can belong to any number of catalogs, and each catalog can be listed to any number of streams.</p>
          </div>
          <div className="actions">
            <button className="dc-btn primary" onClick={() => openCatalogForm()}>
              <i className="fas fa-plus"></i> New catalog
            </button>
          </div>
        </div>

        {db.catalogs.length ? (
          <div className="dc-cards">
            {db.catalogs.map((c) => {
              const mats = c.materialIds.map(matById).filter(Boolean);
              const skus = mats.reduce((n, m) => n + (m.kind === 'variant' ? activeVariants(m) : 1), 0);
              return (
                <div key={c.id} className="dc-card">
                  <h3>{c.name}</h3>
                  <p>{c.description || <span className="dc-muted">No description</span>}</p>
                  <div className="metrics">
                    <div>
                      <b>{mats.length}</b>materials
                    </div>
                    <div>
                      <b>{skus}</b>sellable SKUs
                    </div>
                    <div>
                      <b>{c.streamIds.length}</b>streams
                    </div>
                  </div>
                  <div>
                    {c.streamIds.length ? (
                      c.streamIds.map(streamById).filter(Boolean).map((s) => (
                        <span key={s.id} className="dc-tag navy">
                          {s.name}
                        </span>
                      ))
                    ) : (
                      <span className="dc-muted">Not listed to any stream</span>
                    )}
                  </div>
                  <div className="foot">
                    <button className="dc-btn small" onClick={() => openCatalogForm(c)}>
                      Edit
                    </button>
                    <button className="dc-btn small" onClick={() => openCatalogView(c)}>
                      View materials
                    </button>
                    <button className="dc-btn small ghost danger ms-auto" onClick={() => handleDeleteCatalog(c)}>
                      Delete
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="dc-panel">
            <div className="dc-empty">No catalogs created yet. Click "+ New catalog" to begin.</div>
          </div>
        )}
      </div>
    );
  };

  // STREAMS TAB
  const renderStreams = () => {
    return (
      <div className="dc-streams">
        <div className="dc-page-head">
          <div>
            <h2>Streams</h2>
            <p>Sales or distribution channels. A stream lists every material in the catalogs assigned to it, with duplicates removed.</p>
          </div>
          <div className="actions">
            <button className="dc-btn primary" onClick={() => openStreamForm()}>
              <i className="fas fa-plus"></i> New stream
            </button>
          </div>
        </div>

        {db.streams.length ? (
          <div className="dc-cards">
            {db.streams.map((s) => {
              const st = streamStats(s.id);
              return (
                <div key={s.id} className="dc-card">
                  <h3>{s.name}</h3>
                  <p>{s.description || <span className="dc-muted">No description</span>}</p>
                  <div className="metrics">
                    <div>
                      <b>{st.cats.length}</b>catalogs
                    </div>
                    <div>
                      <b>{st.mats.length}</b>materials
                    </div>
                    <div>
                      <b>{st.skus}</b>sellable SKUs
                    </div>
                  </div>
                  <div>
                    {st.cats.length ? (
                      st.cats.map((c) => (
                        <span key={c.id} className="dc-tag teal">
                          {c.name}
                        </span>
                      ))
                    ) : (
                      <span className="dc-muted">No catalogs listed</span>
                    )}
                  </div>
                  <div className="foot">
                    <button className="dc-btn small primary" onClick={() => openStreamPreview(s)}>
                      Preview listing
                    </button>
                    <button className="dc-btn small" onClick={() => openStreamForm(s)}>
                      Edit
                    </button>
                    <button className="dc-btn small ghost danger ms-auto" onClick={() => handleDeleteStream(s)}>
                      Delete
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="dc-panel">
            <div className="dc-empty">No streams created yet. Click "+ New stream" to begin.</div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="dynamic-catalog">
      {/* Top Navigation Tabs */}
      <div className="dc-nav-tabs">
        <button
          type="button"
          className={`dc-nav-btn ${currentTab === 'materials' ? 'active' : ''}`}
          onClick={() => handleTabClick('materials')}
        >
          <i className="fas fa-box"></i> Materials
          <span className="count">{materialsCount !== undefined && materialsCount > 0 ? materialsCount : (db.materials.length || 6)}</span>
        </button>
        <button
          type="button"
          className={`dc-nav-btn ${currentTab === 'characteristics' ? 'active' : ''}`}
          onClick={() => handleTabClick('characteristics')}
        >
          <i className="fas fa-tags"></i> Characteristics
          <span className="count">{db.characteristics.length}</span>
        </button>
        <button
          type="button"
          className={`dc-nav-btn ${currentTab === 'catalogs' ? 'active' : ''}`}
          onClick={() => handleTabClick('catalogs')}
        >
          <i className="fas fa-book-open"></i> Catalogs
          <span className="count">{db.catalogs.length}</span>
        </button>
        <button
          type="button"
          className={`dc-nav-btn ${currentTab === 'streams' ? 'active' : ''}`}
          onClick={() => handleTabClick('streams')}
        >
          <i className="fas fa-stream"></i> Streams
          <span className="count">{db.streams.length}</span>
        </button>
        <button
          type="button"
          className={`dc-nav-btn ${currentTab === 'overview' ? 'active' : ''}`}
          onClick={() => handleTabClick('overview')}
        >
          <i className="fas fa-th-large"></i> Overview
        </button>

        {/* Global actions: Export JSON and Reset Demo Data */}
        <div className="ms-auto d-flex align-items-center gap-2">
          <button className="dc-btn small" onClick={handleExport} title="Download all catalog data as JSON">
            <i className="fas fa-file-download me-1"></i> Export JSON
          </button>
          <button className="dc-btn small ghost" onClick={handleReset} title="Reset demo data">
            <i className="fas fa-redo-alt me-1"></i> Reset Demo Data
          </button>
        </div>
      </div>

      {/* Main View Area */}
      <div className="dc-content">
        {currentTab === 'materials' && (materialsContent || renderMaterials())}
        {currentTab === 'characteristics' && renderCharacteristics()}
        {currentTab === 'catalogs' && renderCatalogs()}
        {currentTab === 'streams' && renderStreams()}
        {currentTab === 'overview' && renderOverview()}
      </div>

      {/* Toast Notification */}
      {toastMsg && <div className="dc-toast">{toastMsg}</div>}

      {/* MODAL DIALOGS */}
      {modalCfg && (
        <ModalRenderer
          cfg={modalCfg}
          setCfg={setModalCfg}
          db={db}
          setDb={setDb}
          showToast={showToast}
          charById={charById}
          matById={matById}
          catById={catById}
          streamById={streamById}
          catalogsOf={catalogsOf}
          streamsOfMaterial={streamsOfMaterial}
          activeVariants={activeVariants}
          definingIds={definingIds}
          buildVariants={buildVariants}
          attrSummary={attrSummary}
          fmtValue={fmtValue}
          openCharacteristicForm={openCharacteristicForm}
          openMaterialForm={openMaterialForm}
        />
      )}
    </div>
  );
}

// ============================================================================
// MODAL RENDERER COMPONENT
// ============================================================================
function ModalRenderer({
  cfg,
  setCfg,
  db,
  setDb,
  showToast,
  charById,
  matById,
  catById,
  streamById,
  catalogsOf,
  streamsOfMaterial,
  activeVariants,
  definingIds,
  buildVariants,
  attrSummary,
  fmtValue,
  openCharacteristicForm,
  openMaterialForm,
}) {
  const closeModal = () => setCfg(null);

  // 1. MATERIAL DETAIL MODAL
  if (cfg.type === 'material-detail') {
    const m = cfg.data;
    const ids = definingIds(m);
    return (
      <div className="dc-modal-back" onClick={closeModal}>
        <div className="dc-modal wide" onClick={(e) => e.stopPropagation()}>
          <header>
            <h3>{cfg.title}</h3>
            <button className="dc-icon-btn" onClick={closeModal}>
              <i className="fas fa-times"></i>
            </button>
          </header>
          <div className="body">
            <div className="dc-kv">
              <div>
                <span>Type</span>
                {m.kind === 'variant' ? (
                  <span className="dc-tag orange">Variant article</span>
                ) : (
                  <span className="dc-tag navy">Single article</span>
                )}
              </div>
              <div>
                <span>Material group</span>
                <b>{m.group}</b>
              </div>
              <div>
                <span>Base unit</span>
                <b>{m.uom}</b>
              </div>
              <div>
                <span>Variants</span>
                <b>{m.kind === 'variant' ? `${activeVariants(m)} active of ${m.variants?.length || 0}` : '–'}</b>
              </div>
            </div>

            <div className="dc-section-title">Characteristics</div>
            <div className="dc-table-wrap">
              <table className="dc-table">
                <thead>
                  <tr>
                    <th>Characteristic</th>
                    <th>Type</th>
                    <th>Value</th>
                  </tr>
                </thead>
                <tbody>
                  {(m.charIds || []).map((cid) => {
                    const ch = charById(cid);
                    if (!ch) return null;
                    const def = m.kind === 'variant' && m.variantChars?.[cid];
                    return (
                      <tr key={cid}>
                        <td>
                          <b>{ch.name}</b> <span className="dc-muted dc-mono ms-1">{ch.code}</span>
                        </td>
                        <td>
                          <span className={`dc-tag t-${ch.type}`}>{TYPES[ch.type]}</span>
                        </td>
                        <td>
                          {def ? (
                            <>
                              <span className="dc-tag orange">Defines variants</span>{' '}
                              {m.variantChars[cid].join(', ')}
                            </>
                          ) : (
                            fmtValue(ch, m.values?.[cid])
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {m.kind === 'variant' && (
              <>
                <div className="dc-section-title">Variants</div>
                <div className="dc-table-wrap">
                  <table className="dc-table dc-variant-table">
                    <thead>
                      <tr>
                        <th>SKU</th>
                        {ids.map((cid) => (
                          <th key={cid}>{charById(cid)?.name}</th>
                        ))}
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(m.variants || []).map((v) => (
                        <tr key={v.key}>
                          <td className="dc-mono">{v.sku}</td>
                          {ids.map((cid) => (
                            <td key={cid}>{v.combo[cid]}</td>
                          ))}
                          <td>
                            {v.active ? <span className="dc-tag teal">Active</span> : <span className="dc-tag">Inactive</span>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            <div className="dc-section-title">Catalogs and streams</div>
            <p>
              <span className="dc-lbl">Catalogs: </span>
              {catalogsOf(m.id).length ? (
                catalogsOf(m.id).map((c) => (
                  <span key={c.id} className="dc-tag teal">
                    {c.name}
                  </span>
                ))
              ) : (
                <span className="dc-muted">Not in any catalog</span>
              )}
            </p>
            <p>
              <span className="dc-lbl">Listed in streams: </span>
              {streamsOfMaterial(m.id).length ? (
                streamsOfMaterial(m.id).map((s) => (
                  <span key={s.id} className="dc-tag navy">
                    {s.name}
                  </span>
                ))
              ) : (
                <span className="dc-muted">Not listed</span>
              )}
            </p>
          </div>
          <footer>
            <button
              className="dc-btn me-auto"
              onClick={() => {
                closeModal();
                openMaterialForm(m);
              }}
            >
              <i className="fas fa-edit me-1"></i> Edit material
            </button>
            <button className="dc-btn" onClick={closeModal}>
              Close
            </button>
          </footer>
        </div>
      </div>
    );
  }

  // 2. MATERIAL FORM MODAL (CREATE / EDIT)
  if (cfg.type === 'material-form') {
    const d = cfg.data;
    const available = db.characteristics.filter((c) => !d.charIds.includes(c.id));
    const ids = definingIds(d);

    const updateField = (k, v) => {
      setCfg((prev) => ({ ...prev, data: { ...prev.data, [k]: v }, error: '' }));
    };

    const updateValue = (cid, val) => {
      setCfg((prev) => ({
        ...prev,
        data: {
          ...prev.data,
          values: { ...prev.data.values, [cid]: val },
        },
      }));
    };

    const toggleVariantDefining = (cid, checked) => {
      const nextVariantChars = { ...d.variantChars };
      const nextValues = { ...d.values };
      const ch = charById(cid);
      if (checked) {
        const cur = nextValues[cid];
        nextVariantChars[cid] = Array.isArray(cur) ? cur.slice() : cur ? [cur] : [];
        delete nextValues[cid];
      } else {
        delete nextVariantChars[cid];
        nextValues[cid] = ch.type === 'list' ? [] : '';
      }
      const updated = { ...d, variantChars: nextVariantChars, values: nextValues };
      updated.variants = buildVariants(updated, db.characteristics);
      setCfg((prev) => ({ ...prev, data: updated, error: '' }));
    };

    const toggleVariantValue = (cid, val, checked) => {
      const cur = d.variantChars[cid] || [];
      const next = checked ? [...new Set([...cur, val])] : cur.filter((x) => x !== val);
      const updated = { ...d, variantChars: { ...d.variantChars, [cid]: next } };
      updated.variants = buildVariants(updated, db.characteristics);
      setCfg((prev) => ({ ...prev, data: updated, error: '' }));
    };

    const addCharacteristic = (cid) => {
      if (!cid) return;
      const ch = charById(cid);
      const updated = {
        ...d,
        charIds: [...d.charIds, cid],
        values: { ...d.values, [cid]: ch.type === 'list' ? [] : '' },
      };
      setCfg((prev) => ({ ...prev, data: updated, error: '' }));
    };

    const removeCharacteristic = (cid) => {
      const nextCharIds = d.charIds.filter((x) => x !== cid);
      const nextValues = { ...d.values };
      const nextVariantChars = { ...d.variantChars };
      delete nextValues[cid];
      delete nextVariantChars[cid];
      const updated = { ...d, charIds: nextCharIds, values: nextValues, variantChars: nextVariantChars };
      updated.variants = buildVariants(updated, db.characteristics);
      setCfg((prev) => ({ ...prev, data: updated, error: '' }));
    };

    const handleSave = () => {
      const number = (d.number || '').trim();
      const name = (d.name || '').trim();
      if (!number || !name) {
        setCfg((prev) => ({ ...prev, error: 'Material number and description are required.' }));
        return;
      }
      if (db.materials.some((m) => m.id !== d.id && m.number.toLowerCase() === number.toLowerCase())) {
        setCfg((prev) => ({ ...prev, error: `Material number ${number} already exists.` }));
        return;
      }
      let finalVariants = d.variants || [];
      if (d.kind === 'variant') {
        finalVariants = buildVariants(d, db.characteristics);
        if (!finalVariants.length) {
          setCfg((prev) => ({ ...prev, error: 'A variant article needs at least one variant-defining characteristic with values ticked.' }));
          return;
        }
        const skus = finalVariants.map((v) => (v.sku || '').trim());
        if (skus.some((s) => !s)) {
          setCfg((prev) => ({ ...prev, error: 'Every variant needs a SKU.' }));
          return;
        }
        if (new Set(skus).size !== skus.length) {
          setCfg((prev) => ({ ...prev, error: 'Variant SKUs must be unique.' }));
          return;
        }
        const otherSkus = new Set(db.materials.filter((m) => m.id !== d.id).flatMap((m) => (m.variants || []).map((v) => v.sku)));
        const clash = skus.find((s) => otherSkus.has(s));
        if (clash) {
          setCfg((prev) => ({ ...prev, error: `SKU ${clash} is already used by another material.` }));
          return;
        }
      }

      const rec = {
        id: d.id,
        number,
        name,
        group: d.group,
        uom: d.uom,
        kind: d.kind,
        charIds: d.charIds,
        values: d.values,
        variantChars: d.kind === 'variant' ? d.variantChars : {},
        variants: d.kind === 'variant' ? finalVariants.map((v) => ({ ...v, sku: v.sku.trim() })) : [],
      };

      setDb((prev) => {
        const nextMaterials = [...prev.materials];
        const idx = nextMaterials.findIndex((m) => m.id === d.id);
        if (idx >= 0) nextMaterials[idx] = rec;
        else nextMaterials.push(rec);

        const nextCatalogs = prev.catalogs.map((c) => {
          const has = c.materialIds.includes(d.id);
          const want = (d.catalogIds || []).includes(c.id);
          if (want && !has) return { ...c, materialIds: [...c.materialIds, d.id] };
          if (!want && has) return { ...c, materialIds: c.materialIds.filter((x) => x !== d.id) };
          return c;
        });

        return { ...prev, materials: nextMaterials, catalogs: nextCatalogs };
      });

      showToast(cfg.isEdit ? 'Material updated' : 'Material created');
      closeModal();
    };

    return (
      <div className="dc-modal-back" onClick={closeModal}>
        <div className="dc-modal wide" onClick={(e) => e.stopPropagation()}>
          <header>
            <h3>{cfg.title}</h3>
            <button className="dc-icon-btn" onClick={closeModal}>
              <i className="fas fa-times"></i>
            </button>
          </header>
          <div className="body">
            <div className="dc-grid g4">
              <div className="dc-field">
                <label>Material number *</label>
                <input
                  type="text"
                  placeholder="e.g. PC-1002"
                  value={d.number}
                  onChange={(e) => updateField('number', e.target.value)}
                />
              </div>
              <div className="dc-field" style={{ gridColumn: 'span 3' }}>
                <label>Description *</label>
                <input
                  type="text"
                  placeholder="e.g. Pressure cooker, inner lid"
                  value={d.name}
                  onChange={(e) => updateField('name', e.target.value)}
                />
              </div>
              <div className="dc-field" style={{ gridColumn: 'span 2' }}>
                <label>Material group</label>
                <select value={d.group} onChange={(e) => updateField('group', e.target.value)}>
                  {GROUPS.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>
              <div className="dc-field" style={{ gridColumn: 'span 2' }}>
                <label>Base unit of measure</label>
                <select value={d.uom} onChange={(e) => updateField('uom', e.target.value)}>
                  {UOMS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="dc-section-title">Article type</div>
            <div className="dc-seg">
              <label className={d.kind === 'single' ? 'active' : ''}>
                <input
                  type="radio"
                  name="kind"
                  value="single"
                  checked={d.kind === 'single'}
                  onChange={() => {
                    updateField('kind', 'single');
                    updateField('variantChars', {});
                    updateField('variants', []);
                  }}
                />
                Single article
              </label>
              <label className={d.kind === 'variant' ? 'active' : ''}>
                <input
                  type="radio"
                  name="kind"
                  value="variant"
                  checked={d.kind === 'variant'}
                  onChange={() => updateField('kind', 'variant')}
                />
                Variant article
              </label>
            </div>
            <div className="dc-kind-help">
              {d.kind === 'single'
                ? 'One sellable item. Each characteristic gets one value.'
                : 'A generic article. Mark option or list characteristics as variant-defining and tick the values to use; one variant SKU is created for every combination. Other characteristics apply to all variants.'}
            </div>

            <div className="dc-section-title">Characteristics</div>
            {d.charIds.length ? (
              d.charIds.map((cid) => {
                const ch = charById(cid);
                if (!ch) return null;
                const canDefine = d.kind === 'variant' && ch.variantCapable && (ch.type === 'option' || ch.type === 'list');
                const defining = canDefine && !!d.variantChars?.[cid];
                return (
                  <div key={cid} className={`dc-char-row ${defining ? 'defining' : ''}`}>
                    <div className="dc-char-head">
                      <b>{ch.name}</b>
                      <span className="dc-muted dc-mono">{ch.code}</span>
                      <span className={`dc-tag t-${ch.type}`}>{TYPES[ch.type]}</span>
                      <div className="right">
                        {canDefine && (
                          <label className="dc-toggle">
                            <input
                              type="checkbox"
                              checked={defining}
                              onChange={(e) => toggleVariantDefining(cid, e.target.checked)}
                            />
                            Defines variants
                          </label>
                        )}
                        <button
                          className="dc-icon-btn danger"
                          onClick={() => removeCharacteristic(cid)}
                          title="Remove characteristic"
                        >
                          <i className="fas fa-trash"></i>
                        </button>
                      </div>
                    </div>

                    {defining ? (
                      <div className="dc-checks">
                        {ch.values.map((o) => (
                          <label key={o}>
                            <input
                              type="checkbox"
                              checked={(d.variantChars[cid] || []).includes(o)}
                              onChange={(e) => toggleVariantValue(cid, o, e.target.checked)}
                            />
                            {o}
                          </label>
                        ))}
                      </div>
                    ) : (
                      <div>
                        {ch.type === 'text' && (
                          <input
                            type="text"
                            placeholder="Enter text"
                            value={d.values[cid] || ''}
                            onChange={(e) => updateValue(cid, e.target.value)}
                          />
                        )}
                        {ch.type === 'number' && (
                          <div className="dc-inline">
                            <input
                              type="number"
                              step="any"
                              placeholder="0"
                              value={d.values[cid] ?? ''}
                              onChange={(e) => updateValue(cid, e.target.value === '' ? '' : Number(e.target.value))}
                            />
                            {ch.unit && <span className="dc-muted">{ch.unit}</span>}
                          </div>
                        )}
                        {ch.type === 'option' && (
                          <select
                            value={d.values[cid] || ''}
                            onChange={(e) => updateValue(cid, e.target.value)}
                            style={{ minWidth: 220 }}
                          >
                            <option value="">Select one</option>
                            {ch.values.map((o) => (
                              <option key={o} value={o}>
                                {o}
                              </option>
                            ))}
                          </select>
                        )}
                        {ch.type === 'list' && (
                          <div className="dc-checks">
                            {ch.values.map((o) => {
                              const arr = Array.isArray(d.values[cid]) ? d.values[cid] : [];
                              return (
                                <label key={o}>
                                  <input
                                    type="checkbox"
                                    checked={arr.includes(o)}
                                    onChange={(e) => {
                                      const next = e.target.checked
                                        ? [...new Set([...arr, o])]
                                        : arr.filter((x) => x !== o);
                                      updateValue(cid, next);
                                    }}
                                  />
                                  {o}
                                </label>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            ) : (
              <div className="dc-note">No characteristics assigned yet. Add them below.</div>
            )}

            <div className="dc-add-row mt-2">
              <select id="char-picker" defaultValue="">
                <option value="" disabled>
                  Select characteristic to add
                </option>
                {available.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} · {TYPES[c.type]}
                    {c.variantCapable ? ' · can define variants' : ''}
                  </option>
                ))}
              </select>
              <button
                className="dc-btn"
                disabled={!available.length}
                onClick={() => {
                  const el = document.getElementById('char-picker');
                  if (el?.value) {
                    addCharacteristic(el.value);
                    el.value = '';
                  }
                }}
              >
                Add characteristic
              </button>
              <button
                className="dc-btn ghost"
                onClick={() => {
                  openCharacteristicForm(null, (newId) => {
                    addCharacteristic(newId);
                  });
                }}
              >
                + New characteristic
              </button>
            </div>

            {d.kind === 'variant' && (
              <>
                <div className="dc-section-title">Variants ({d.variants?.length || 0})</div>
                {!ids.length ? (
                  <div className="dc-note warn">
                    Mark at least one option or list characteristic as "Defines variants" and tick its values to generate variants.
                  </div>
                ) : (
                  <div className="dc-table-wrap">
                    <table className="dc-table dc-variant-table">
                      <thead>
                        <tr>
                          <th>Active</th>
                          <th>SKU</th>
                          {ids.map((cid) => (
                            <th key={cid}>{charById(cid)?.name}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {(d.variants || []).map((v, idx) => (
                          <tr key={v.key}>
                            <td>
                              <input
                                type="checkbox"
                                checked={v.active}
                                onChange={(e) => {
                                  const next = [...d.variants];
                                  next[idx] = { ...next[idx], active: e.target.checked };
                                  updateField('variants', next);
                                }}
                              />
                            </td>
                            <td>
                              <input
                                type="text"
                                className="dc-mono"
                                value={v.sku}
                                onChange={(e) => {
                                  const next = [...d.variants];
                                  next[idx] = { ...next[idx], sku: e.target.value };
                                  updateField('variants', next);
                                }}
                              />
                            </td>
                            {ids.map((cid) => (
                              <td key={cid}>{v.combo[cid]}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}

            <div className="dc-section-title">Catalogs</div>
            {db.catalogs.length ? (
              <div className="dc-checks">
                {db.catalogs.map((c) => (
                  <label key={c.id}>
                    <input
                      type="checkbox"
                      checked={(d.catalogIds || []).includes(c.id)}
                      onChange={(e) => {
                        const cur = d.catalogIds || [];
                        const next = e.target.checked ? [...new Set([...cur, c.id])] : cur.filter((x) => x !== c.id);
                        updateField('catalogIds', next);
                      }}
                    />
                    {c.name}
                  </label>
                ))}
              </div>
            ) : (
              <div className="dc-note">No catalogs created yet.</div>
            )}
          </div>
          <footer>
            {cfg.error && <span className="err">{cfg.error}</span>}
            <button className="dc-btn" onClick={closeModal}>
              Cancel
            </button>
            <button className="dc-btn primary" onClick={handleSave}>
              Save material
            </button>
          </footer>
        </div>
      </div>
    );
  }

  // 3. CHARACTERISTIC FORM MODAL
  if (cfg.type === 'char-form') {
    const d = cfg.data;
    const valuesText = cfg.valuesText;
    const used = cfg.used;

    const handleSaveChar = () => {
      const code = (d.code || '').trim().toUpperCase().replace(/\s+/g, '_');
      const name = (d.name || '').trim();
      if (!code || !name) {
        setCfg((prev) => ({ ...prev, error: 'Code and name are required.' }));
        return;
      }
      if (db.characteristics.some((c) => c.id !== d.id && c.code === code)) {
        setCfg((prev) => ({ ...prev, error: `Code ${code} already exists.` }));
        return;
      }

      let values = [];
      let variantCapable = d.variantCapable;
      if (d.type === 'list' || d.type === 'option') {
        values = [...new Set(valuesText.split('\n').map((v) => v.trim()).filter(Boolean))];
        if (!values.length) {
          setCfg((prev) => ({ ...prev, error: 'Add at least one allowed value.' }));
          return;
        }
      } else {
        values = [];
        variantCapable = false;
      }

      const rec = {
        ...d,
        code,
        name,
        values,
        variantCapable,
        unit: d.type === 'number' ? d.unit : '',
      };

      setDb((prev) => {
        const nextChars = [...prev.characteristics];
        const idx = nextChars.findIndex((c) => c.id === d.id);
        if (idx >= 0) nextChars[idx] = rec;
        else nextChars.push(rec);

        // Update materials using this characteristic
        const nextMaterials = prev.materials.map((m) => {
          if (!m.charIds?.includes(d.id)) return m;
          const nextValues = { ...m.values };
          const nextVariantChars = { ...m.variantChars };
          if (values.length) {
            const v = nextValues[d.id];
            if (Array.isArray(v)) nextValues[d.id] = v.filter((x) => values.includes(x));
            else if (v && !values.includes(v)) nextValues[d.id] = '';

            if (nextVariantChars[d.id]) {
              nextVariantChars[d.id] = nextVariantChars[d.id].filter((x) => values.includes(x));
              if (!variantCapable) {
                delete nextVariantChars[d.id];
                nextValues[d.id] = d.type === 'list' ? [] : '';
              }
            }
          }
          const updatedM = { ...m, values: nextValues, variantChars: nextVariantChars };
          updatedM.variants = buildVariants(updatedM, nextChars);
          return updatedM;
        });

        return { ...prev, characteristics: nextChars, materials: nextMaterials };
      });

      showToast(cfg.isEdit ? 'Characteristic updated' : 'Characteristic created');
      closeModal();
      cfg.onCreated?.(d.id);
    };

    return (
      <div className="dc-modal-back" onClick={closeModal}>
        <div className="dc-modal" onClick={(e) => e.stopPropagation()}>
          <header>
            <h3>{cfg.title}</h3>
            <button className="dc-icon-btn" onClick={closeModal}>
              <i className="fas fa-times"></i>
            </button>
          </header>
          <div className="body">
            <div className="dc-grid">
              <div className="dc-field">
                <label>Code *</label>
                <input
                  type="text"
                  placeholder="e.g. HANDLE_TYPE"
                  className="dc-mono"
                  value={d.code}
                  onChange={(e) => setCfg((prev) => ({ ...prev, data: { ...prev.data, code: e.target.value } }))}
                />
              </div>
              <div className="dc-field">
                <label>Name *</label>
                <input
                  type="text"
                  placeholder="e.g. Handle type"
                  value={d.name}
                  onChange={(e) => setCfg((prev) => ({ ...prev, data: { ...prev.data, name: e.target.value } }))}
                />
              </div>
              <div className="dc-field full">
                <label>Data type *</label>
                <select
                  disabled={used > 0}
                  value={d.type}
                  onChange={(e) => {
                    const newType = e.target.value;
                    setCfg((prev) => ({
                      ...prev,
                      data: {
                        ...prev.data,
                        type: newType,
                        variantCapable: newType === 'text' || newType === 'number' ? false : prev.data.variantCapable,
                      },
                    }));
                  }}
                >
                  {Object.entries(TYPES).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
                <span className="hint">
                  {used > 0
                    ? `Type is locked because ${used} material(s) use this characteristic.`
                    : d.type === 'list'
                    ? 'Several values can be chosen per material.'
                    : d.type === 'option'
                    ? 'Exactly one value is chosen per material.'
                    : d.type === 'number'
                    ? 'A numeric value, with an optional unit.'
                    : 'Free text.'}
                </span>
              </div>
              {d.type === 'number' && (
                <div className="dc-field">
                  <label>Unit</label>
                  <input
                    type="text"
                    placeholder="e.g. W, mm, months"
                    value={d.unit}
                    onChange={(e) => setCfg((prev) => ({ ...prev, data: { ...prev.data, unit: e.target.value } }))}
                  />
                </div>
              )}
              {(d.type === 'list' || d.type === 'option') && (
                <>
                  <div className="dc-field full">
                    <label>
                      Allowed values * <span className="dc-muted">(one per line)</span>
                    </label>
                    <textarea
                      rows="5"
                      value={valuesText}
                      onChange={(e) => setCfg((prev) => ({ ...prev, valuesText: e.target.value }))}
                      placeholder="e.g.&#10;Black&#10;Red&#10;Silver"
                    />
                  </div>
                  <div className="dc-field full">
                    <label className="dc-toggle text-dark">
                      <input
                        type="checkbox"
                        checked={d.variantCapable}
                        onChange={(e) =>
                          setCfg((prev) => ({
                            ...prev,
                            data: { ...prev.data, variantCapable: e.target.checked },
                          }))
                        }
                      />
                      Can define variants (used to generate variant SKUs on variant articles)
                    </label>
                  </div>
                </>
              )}
              <div className="dc-field full">
                <label>Description</label>
                <input
                  type="text"
                  placeholder="Optional"
                  value={d.description}
                  onChange={(e) => setCfg((prev) => ({ ...prev, data: { ...prev.data, description: e.target.value } }))}
                />
              </div>
            </div>
          </div>
          <footer>
            {cfg.error && <span className="err">{cfg.error}</span>}
            <button className="dc-btn" onClick={closeModal}>
              Cancel
            </button>
            <button className="dc-btn primary" onClick={handleSaveChar}>
              Save characteristic
            </button>
          </footer>
        </div>
      </div>
    );
  }

  // 4. CATALOG FORM MODAL
  if (cfg.type === 'catalog-form') {
    const d = cfg.data;
    const q = (cfg.q || '').toLowerCase();

    const handleSaveCatalog = () => {
      const name = (d.name || '').trim();
      if (!name) {
        setCfg((prev) => ({ ...prev, error: 'Catalog name is required.' }));
        return;
      }
      if (db.catalogs.some((c) => c.id !== d.id && c.name.toLowerCase() === name.toLowerCase())) {
        setCfg((prev) => ({ ...prev, error: 'A catalog with this name already exists.' }));
        return;
      }
      const rec = { ...d, name };
      setDb((prev) => {
        const nextCatalogs = [...prev.catalogs];
        const idx = nextCatalogs.findIndex((c) => c.id === d.id);
        if (idx >= 0) nextCatalogs[idx] = rec;
        else nextCatalogs.push(rec);
        return { ...prev, catalogs: nextCatalogs };
      });
      showToast(cfg.isEdit ? 'Catalog updated' : 'Catalog created');
      closeModal();
    };

    return (
      <div className="dc-modal-back" onClick={closeModal}>
        <div className="dc-modal wide" onClick={(e) => e.stopPropagation()}>
          <header>
            <h3>{cfg.title}</h3>
            <button className="dc-icon-btn" onClick={closeModal}>
              <i className="fas fa-times"></i>
            </button>
          </header>
          <div className="body">
            <div className="dc-grid">
              <div className="dc-field">
                <label>Catalog name *</label>
                <input
                  type="text"
                  placeholder="e.g. Monsoon range 2027"
                  value={d.name}
                  onChange={(e) => setCfg((prev) => ({ ...prev, data: { ...prev.data, name: e.target.value } }))}
                />
              </div>
              <div className="dc-field">
                <label>Description</label>
                <input
                  type="text"
                  placeholder="e.g. Seasonal promotion range"
                  value={d.description}
                  onChange={(e) => setCfg((prev) => ({ ...prev, data: { ...prev.data, description: e.target.value } }))}
                />
              </div>
            </div>

            <div className="dc-section-title">Materials ({d.materialIds.length} selected)</div>
            <div className="dc-search mb-2" style={{ maxWidth: 'none' }}>
              <i className="fas fa-search"></i>
              <input
                type="search"
                placeholder="Filter materials"
                value={cfg.q}
                onChange={(e) => setCfg((prev) => ({ ...prev, q: e.target.value }))}
              />
            </div>
            <div className="dc-pick-list">
              {db.materials.map((m) => {
                const match = !q || (m.number + ' ' + m.name + ' ' + m.group).toLowerCase().includes(q);
                if (!match) return null;
                const checked = d.materialIds.includes(m.id);
                return (
                  <label key={m.id}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        const next = e.target.checked
                          ? [...new Set([...d.materialIds, m.id])]
                          : d.materialIds.filter((x) => x !== m.id);
                        setCfg((prev) => ({ ...prev, data: { ...prev.data, materialIds: next } }));
                      }}
                    />
                    <span className="dc-mono me-2 fw-semibold">{m.number}</span>
                    <b>{m.name}</b>
                    <span className="meta">
                      {m.kind === 'variant' ? (
                        <span className="dc-tag orange">Variant ({activeVariants(m)} SKUs)</span>
                      ) : (
                        <span className="dc-tag navy">Single</span>
                      )}
                    </span>
                  </label>
                );
              })}
            </div>

            <div className="dc-section-title">List this catalog to streams</div>
            {db.streams.length ? (
              <div className="dc-checks">
                {db.streams.map((s) => (
                  <label key={s.id}>
                    <input
                      type="checkbox"
                      checked={d.streamIds.includes(s.id)}
                      onChange={(e) => {
                        const next = e.target.checked
                          ? [...new Set([...d.streamIds, s.id])]
                          : d.streamIds.filter((x) => x !== s.id);
                        setCfg((prev) => ({ ...prev, data: { ...prev.data, streamIds: next } }));
                      }}
                    />
                    {s.name}
                  </label>
                ))}
              </div>
            ) : (
              <div className="dc-note">No streams created yet.</div>
            )}
          </div>
          <footer>
            {cfg.error && <span className="err">{cfg.error}</span>}
            <button className="dc-btn" onClick={closeModal}>
              Cancel
            </button>
            <button className="dc-btn primary" onClick={handleSaveCatalog}>
              Save catalog
            </button>
          </footer>
        </div>
      </div>
    );
  }

  // 5. CATALOG VIEW MODAL
  if (cfg.type === 'catalog-view') {
    const c = cfg.data;
    const mats = c.materialIds.map(matById).filter(Boolean);
    return (
      <div className="dc-modal-back" onClick={closeModal}>
        <div className="dc-modal wide" onClick={(e) => e.stopPropagation()}>
          <header>
            <h3>{c.name}</h3>
            <button className="dc-icon-btn" onClick={closeModal}>
              <i className="fas fa-times"></i>
            </button>
          </header>
          <div className="body">
            <p className="dc-muted mt-0">{c.description || 'No description'}</p>
            <p>
              <span className="dc-lbl">Listed in: </span>
              {c.streamIds.length ? (
                c.streamIds.map(streamById).filter(Boolean).map((s) => (
                  <span key={s.id} className="dc-tag navy">
                    {s.name}
                  </span>
                ))
              ) : (
                <span className="dc-muted">No streams</span>
              )}
            </p>

            <div className="dc-section-title">Products ({mats.length})</div>
            {mats.length ? (
              mats.map((m) => (
                <div key={m.id} className="dc-prod">
                  <div className="dc-prod-top">
                    <span className="dc-mono me-2 fw-semibold text-primary">{m.number}</span>
                    <b>{m.name}</b>
                    {m.kind === 'variant' ? (
                      <span className="dc-tag orange">Variant article</span>
                    ) : (
                      <span className="dc-tag navy">Single article</span>
                    )}
                    <span className="dc-tag">{m.group}</span>
                  </div>
                  <div className="attrs">{attrSummary(m) || 'No characteristics'}</div>
                  {m.kind === 'variant' && (
                    <div className="skus">
                      {(m.variants || [])
                        .filter((v) => v.active)
                        .map((v) => (
                          <span key={v.key} className="dc-tag teal dc-mono" title={JSON.stringify(v.combo)}>
                            {v.sku}
                          </span>
                        ))}
                    </div>
                  )}
                </div>
              ))
            ) : (
              <div className="dc-empty">No materials in this catalog.</div>
            )}
          </div>
          <footer>
            <button className="dc-btn" onClick={closeModal}>
              Close
            </button>
          </footer>
        </div>
      </div>
    );
  }

  // 6. STREAM FORM MODAL
  if (cfg.type === 'stream-form') {
    const d = cfg.data;
    const catIds = cfg.catIds || [];

    const handleSaveStream = () => {
      const name = (d.name || '').trim();
      if (!name) {
        setCfg((prev) => ({ ...prev, error: 'Stream name is required.' }));
        return;
      }
      if (db.streams.some((s) => s.id !== d.id && s.name.toLowerCase() === name.toLowerCase())) {
        setCfg((prev) => ({ ...prev, error: 'A stream with this name already exists.' }));
        return;
      }
      const rec = { ...d, name };
      setDb((prev) => {
        const nextStreams = [...prev.streams];
        const idx = nextStreams.findIndex((s) => s.id === d.id);
        if (idx >= 0) nextStreams[idx] = rec;
        else nextStreams.push(rec);

        const nextCatalogs = prev.catalogs.map((c) => {
          const has = c.streamIds.includes(d.id);
          const want = catIds.includes(c.id);
          if (want && !has) return { ...c, streamIds: [...c.streamIds, d.id] };
          if (!want && has) return { ...c, streamIds: c.streamIds.filter((x) => x !== d.id) };
          return c;
        });

        return { ...prev, streams: nextStreams, catalogs: nextCatalogs };
      });
      showToast(cfg.isEdit ? 'Stream updated' : 'Stream created');
      closeModal();
    };

    return (
      <div className="dc-modal-back" onClick={closeModal}>
        <div className="dc-modal" onClick={(e) => e.stopPropagation()}>
          <header>
            <h3>{cfg.title}</h3>
            <button className="dc-icon-btn" onClick={closeModal}>
              <i className="fas fa-times"></i>
            </button>
          </header>
          <div className="body">
            <div className="dc-grid">
              <div className="dc-field">
                <label>Stream name *</label>
                <input
                  type="text"
                  placeholder="e.g. Quick commerce"
                  value={d.name}
                  onChange={(e) => setCfg((prev) => ({ ...prev, data: { ...prev.data, name: e.target.value } }))}
                />
              </div>
              <div className="dc-field">
                <label>Description</label>
                <input
                  type="text"
                  placeholder="e.g. On-demand delivery channels"
                  value={d.description}
                  onChange={(e) => setCfg((prev) => ({ ...prev, data: { ...prev.data, description: e.target.value } }))}
                />
              </div>
            </div>

            <div className="dc-section-title">Catalogs listed in this stream</div>
            {db.catalogs.length ? (
              <div className="dc-checks">
                {db.catalogs.map((c) => (
                  <label key={c.id}>
                    <input
                      type="checkbox"
                      checked={catIds.includes(c.id)}
                      onChange={(e) => {
                        const next = e.target.checked ? [...new Set([...catIds, c.id])] : catIds.filter((x) => x !== c.id);
                        setCfg((prev) => ({ ...prev, catIds: next }));
                      }}
                    />
                    {c.name}
                  </label>
                ))}
              </div>
            ) : (
              <div className="dc-note">No catalogs created yet.</div>
            )}
          </div>
          <footer>
            {cfg.error && <span className="err">{cfg.error}</span>}
            <button className="dc-btn" onClick={closeModal}>
              Cancel
            </button>
            <button className="dc-btn primary" onClick={handleSaveStream}>
              Save stream
            </button>
          </footer>
        </div>
      </div>
    );
  }

  // 7. STREAM PREVIEW MODAL
  if (cfg.type === 'stream-preview') {
    const s = cfg.data;
    const cats = db.catalogs.filter((c) => c.streamIds.includes(s.id));
    const mids = new Set();
    cats.forEach((c) => c.materialIds.forEach((m) => mids.add(m)));
    const mats = [...mids].map(matById).filter(Boolean);
    const skus = mats.reduce((n, m) => n + (m.kind === 'variant' ? activeVariants(m) : 1), 0);

    return (
      <div className="dc-modal-back" onClick={closeModal}>
        <div className="dc-modal wide" onClick={(e) => e.stopPropagation()}>
          <header>
            <h3>{cfg.title}</h3>
            <button className="dc-icon-btn" onClick={closeModal}>
              <i className="fas fa-times"></i>
            </button>
          </header>
          <div className="body">
            <div className="dc-kv">
              <div>
                <span>Catalogs</span>
                <b>{cats.length}</b>
              </div>
              <div>
                <span>Materials</span>
                <b>{mats.length}</b>
              </div>
              <div>
                <span>Sellable SKUs</span>
                <b>{skus}</b>
              </div>
              <div>
                <span>Variant articles</span>
                <b>{mats.filter((m) => m.kind === 'variant').length}</b>
              </div>
            </div>

            <div className="dc-section-title">By catalog</div>
            {cats.length ? (
              cats.map((c) => {
                const catMats = c.materialIds.map(matById).filter(Boolean);
                return (
                  <div key={c.id} className="dc-listing-cat">
                    <h4>
                      {c.name} <span className="dc-tag ms-2">{catMats.length} materials</span>
                    </h4>
                    {catMats.length ? (
                      catMats.map((m) => (
                        <div key={m.id} className="dc-prod">
                          <div className="dc-prod-top">
                            <span className="dc-mono me-2 fw-semibold text-primary">{m.number}</span>
                            <b>{m.name}</b>
                            {m.kind === 'variant' ? (
                              <span className="dc-tag orange">Variant article</span>
                            ) : (
                              <span className="dc-tag navy">Single article</span>
                            )}
                            <span className="dc-tag">{m.group}</span>
                          </div>
                          <div className="attrs">{attrSummary(m) || 'No characteristics'}</div>
                          {m.kind === 'variant' && (
                            <div className="skus">
                              {(m.variants || [])
                                .filter((v) => v.active)
                                .map((v) => (
                                  <span key={v.key} className="dc-tag teal dc-mono" title={JSON.stringify(v.combo)}>
                                    {v.sku}
                                  </span>
                                ))}
                            </div>
                          )}
                        </div>
                      ))
                    ) : (
                      <div className="dc-muted">Empty catalog</div>
                    )}
                  </div>
                );
              })
            ) : (
              <div className="dc-empty">No catalogs are listed to this stream yet.</div>
            )}
          </div>
          <footer>
            <button className="dc-btn" onClick={closeModal}>
              Close
            </button>
          </footer>
        </div>
      </div>
    );
  }

  return null;
}
