import React, { useState, useEffect, useRef } from 'react';
import QrScannerModal from '../common/QrScannerModal';
import '../common/QrScannerModal.css';
import './material-inward-verification.css';
import PageHeader from '../common/PageHeader';

// Utility functions
const nf = (n) => (n == null ? "0" : new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(n));
const sum = (arr, fn) => (arr || []).reduce((a, x) => a + (fn(x) || 0), 0);
const now = () => new Date().toISOString();

const STAGES = [
  { id: "seal", title: "Seal check", sub: "Every box, before opening" },
  { id: "count", title: "Count", sub: "Key each quantity, by batch" },
  { id: "reconcile", title: "Reconcile & decide", sub: "The numbers, then the call" },
  { id: "outcome", title: "Inward / Return", sub: "Warehouse or vendor" },
];

const DEFAULT_COUNTRIES = [
  { name: "India", code: "IN" },
  { name: "United States", code: "US" },
  { name: "China", code: "CN" },
  { name: "Germany", code: "DE" },
  { name: "Japan", code: "JP" },
  { name: "United Kingdom", code: "GB" },
  { name: "South Korea", code: "KR" },
  { name: "France", code: "FR" },
  { name: "Italy", code: "IT" },
  { name: "Taiwan", code: "TW" },
  { name: "Singapore", code: "SG" },
  { name: "Vietnam", code: "VN" },
  { name: "Thailand", code: "TH" },
  { name: "Malaysia", code: "MY" },
  { name: "Indonesia", code: "ID" },
  { name: "Australia", code: "AU" },
  { name: "Canada", code: "CA" },
  { name: "Mexico", code: "MX" },
  { name: "Brazil", code: "BR" },
  { name: "Netherlands", code: "NL" },
  { name: "Switzerland", code: "CH" },
  { name: "Sweden", code: "SE" },
  { name: "Spain", code: "ES" },
  { name: "Poland", code: "PL" },
  { name: "Turkey", code: "TR" },
  { name: "United Arab Emirates", code: "AE" },
  { name: "Saudi Arabia", code: "SA" },
  { name: "South Africa", code: "ZA" },
  { name: "Austria", code: "AT" },
  { name: "Belgium", code: "BE" },
  { name: "Czech Republic", code: "CZ" },
  { name: "Denmark", code: "DK" },
  { name: "Finland", code: "FI" },
  { name: "Hungary", code: "HU" },
  { name: "Ireland", code: "IE" },
  { name: "Israel", code: "IL" },
  { name: "Norway", code: "NO" },
  { name: "Philippines", code: "PH" },
  { name: "Portugal", code: "PT" },
  { name: "Romania", code: "RO" },
  { name: "Russia", code: "RU" },
  { name: "Slovakia", code: "SK" }
].sort((a, b) => a.name.localeCompare(b.name));

const COUNTRY_NAME_TO_CODE = DEFAULT_COUNTRIES.reduce((acc, c) => {
  acc[c.name.toLowerCase()] = c.code;
  acc[c.code.toLowerCase()] = c.code;
  return acc;
}, {});

const getCountryCode = (country) => {
  if (!country) return "";
  const s = String(country).trim();
  if (s.length === 2 && s === s.toUpperCase()) return s;
  return COUNTRY_NAME_TO_CODE[s.toLowerCase()] || s.substring(0, 2).toUpperCase();
};


// Putaway bin entry, per line/batch — a controlled input (so what's typed is actually captured
// into state, unlike the old defaultValue-only field) with live autocomplete against the chosen
// warehouse's real bins (GET /api/mm/warehouses/{wh}/bins?search=...). Typing is still accepted
// even without picking a suggestion, so a bin that isn't in the master data yet doesn't block
// putaway — this only helps get the common case right, it doesn't hard-validate.
const warehouseBinsCache = new Map();

const BinField = ({ warehouseNo, value, onChange, isInvalid, disabled = false }) => {
  const [bins, setBins] = useState([]);
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef(null);

  useEffect(() => {
    if (!warehouseNo) {
      setBins([]);
      return;
    }
    const whKey = String(warehouseNo).trim().toUpperCase();
    if (warehouseBinsCache.has(whKey)) {
      setBins(warehouseBinsCache.get(whKey));
      return;
    }
    const token = localStorage.getItem('token');
    fetch(`/api/mm/warehouses/${encodeURIComponent(whKey)}/bins?limit=500`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {}
    })
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        const binList = (data && Array.isArray(data.bins)) ? data.bins.map(b => b.binCode || b).filter(Boolean) : [];
        warehouseBinsCache.set(whKey, binList);
        setBins(binList);
      })
      .catch(() => {
        setBins([]);
      });
  }, [warehouseNo]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const datalistId = `bin-options-${warehouseNo || 'wh'}`;
  const filteredBins = bins.filter(b => !value || b.toUpperCase().includes(String(value).trim().toUpperCase()));

  return (
    <div ref={dropdownRef} style={{ position: 'relative', width: '125px' }}>
      <div className="miv-cnt" style={{
        display: 'flex',
        alignItems: 'center',
        width: '100%',
        padding: 0,
        overflow: 'hidden',
        background: isInvalid ? '#fff5f5' : '#fff',
        border: isInvalid ? '1.5px solid #ef4444' : '1px solid #ccc',
        borderRadius: '3px',
        boxShadow: isInvalid ? '0 0 0 1px rgba(239, 68, 68, 0.2)' : 'none'
      }}>
        <input
          list={datalistId}
          style={{
            border: 'none',
            outline: 'none',
            flex: 1,
            minWidth: 0,
            padding: '3px 6px',
            fontSize: '11px',
            background: 'transparent',
            color: isInvalid ? '#b91c1c' : '#1e293b',
            fontWeight: isInvalid ? '600' : '500',
            fontFamily: 'monospace'
          }}
          placeholder={disabled ? (value || '—') : (warehouseNo ? (isInvalid ? 'Bin Req *' : 'Select / Enter...') : 'no WH')}
          disabled={!warehouseNo}
          value={value || ''}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          onFocus={() => { if (bins.length > 0) setIsOpen(true); }}
        />
        {bins.length > 0 && (
          <button
            type="button"
            tabIndex={-1}
            onClick={() => setIsOpen(!isOpen)}
            style={{
              background: 'none',
              border: 'none',
              padding: '2px 5px',
              cursor: 'pointer',
              color: '#64748b',
              fontSize: '9px',
              display: 'flex',
              alignItems: 'center'
            }}
            title="Show Bins"
          >
            <i className={`fas fa-chevron-${isOpen ? 'up' : 'down'}`} />
          </button>
        )}
      </div>

      <datalist id={datalistId}>
        {bins.map(b => (
          <option key={b} value={b} />
        ))}
      </datalist>

      {isOpen && bins.length > 0 && (
        <div style={{
          position: 'absolute',
          top: '100%',
          left: 0,
          width: '180px',
          maxHeight: '160px',
          overflowY: 'auto',
          background: '#fff',
          border: '1px solid #cbd5e1',
          borderRadius: '4px',
          boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
          zIndex: 9999,
          marginTop: '2px'
        }}>
          {filteredBins.length === 0 ? (
            <div style={{ padding: '6px 8px', fontSize: '11px', color: '#94a3b8' }}>No matching bins</div>
          ) : (
            filteredBins.map(b => (
              <div
                key={b}
                style={{
                  padding: '5px 8px',
                  fontSize: '11px',
                  fontFamily: 'monospace',
                  cursor: 'pointer',
                  background: (b === value) ? '#eff6ff' : 'transparent',
                  color: (b === value) ? '#1d4ed8' : '#1e293b',
                  borderBottom: '1px solid #f1f5f9'
                }}
                onMouseDown={() => {
                  onChange(b);
                  setIsOpen(false);
                }}
                onMouseEnter={e => e.currentTarget.style.background = '#f8fafc'}
                onMouseLeave={e => e.currentTarget.style.background = (b === value) ? '#eff6ff' : 'transparent'}
              >
                {b}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};

export default function MaterialInwardVerification({ gateEntryId, onBack }) {
  const [C, setC] = useState(null);
  const [selBox, setSelBox] = useState(null);
  const [echo, setEcho] = useState({ kind: "idle", text: "Ready.", sub: "" });
  const [dialogContent, setDialogContent] = useState(null);
  const [toastMessage, setToastMessage] = useState(null);
  const [plants, setPlants] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [countries, setCountries] = useState(DEFAULT_COUNTRIES);
  const [isQrModalOpen, setIsQrModalOpen] = useState(false);
  const [loading, setLoading] = useState(!!gateEntryId);

  const getWarehousesForPlant = (plantCode) => {
    if (!plantCode) return warehouses;
    const p = String(plantCode).trim().toLowerCase();
    const matched = warehouses.filter(w => String(w.plantCode || '').trim().toLowerCase() === p);
    return matched.length > 0 ? matched : warehouses;
  };

  const isZCON = (item) => {
    if (C?.doc_type_code && String(C.doc_type_code).trim().toUpperCase() === 'ZCON') return true;
    if (!item) return false;
    const t = String(item.material_type || item.materialType || '').trim().toUpperCase();
    return t === 'ZCON';
  };

  const isWarehouseBinRequired = (whNo, confKey, matType) => {
    const s = String(whNo || '').trim().toUpperCase();
    const m = String(matType || '').trim().toUpperCase();
    if (s === 'CN01' || m === 'ZCON') return false;
    if (s === '304' || s === 'RM01') return false;
    const key = (confKey != null) ? String(confKey).trim() : (C?.confirmation_control_key ? String(C.confirmation_control_key).trim() : '');
    // If confirmation control key is present, bin IS REQUIRED for raw materials
    if (key) {
      const wh = warehouses.find(w => String(w.warehouseNo || '').trim().toUpperCase() === s || String(w.code || '').trim().toUpperCase() === s);
      if (wh && (wh.totalBins === 0 || wh.binCount === 0 || wh.bins === 0)) return false;
      return true;
    }
    if (!s) return false;
    const wh = warehouses.find(w => String(w.warehouseNo || '').trim().toUpperCase() === s || String(w.code || '').trim().toUpperCase() === s);
    if (wh && (wh.totalBins === 0 || wh.binCount === 0 || wh.bins === 0)) return false;
    return true;
  };

  const resolveDefaultWarehouse = (linePlant, confKey, matType) => {
    const m = String(matType || '').trim().toUpperCase();
    if (m === 'ZCON' || C?.doc_type_code === 'ZCON') return 'CN01';
    const p = String(linePlant || '').trim();
    const key = (confKey != null) ? String(confKey).trim() : '';
    if (p === '2100') {
      if (!key) {
        return '304';
      } else {
        return '303';
      }
    }
    const availWhs = getWarehousesForPlant(p);
    return (availWhs.find(w => String(w.plantCode || '').trim().toLowerCase() === p.toLowerCase()) || availWhs[0])?.warehouseNo || '';
  };

  const isZFRM = (item) => {
    if (C?.doc_type_code && String(C.doc_type_code).trim().toUpperCase() === 'ZFRM') return true;
    if (C?.raw_material === true) return true;
    if (!item) return false;
    const t = String(item.material_type || item.materialType || '').trim().toUpperCase();
    return t === 'ZFRM';
  };
  // Guards the raise-inward/raise-return buttons against a double-submit while their async call
  // is in flight. Was read/set throughout the outcome stage but never actually declared, so any
  // render that reached that stage threw "isSubmitting is not defined" -- an uncaught error with
  // no boundary around it, which blanks the whole page, not just this component.
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [boxCountInput, setBoxCountInput] = useState(1);
  const [expandedUnits, setExpandedUnits] = useState({});

  // Focus ref for popup dialog
  const dialogRef = useRef(null);

  // Auto-focus the first input/field whenever a popup dialog opens
  useEffect(() => {
    if (dialogContent) {
      const timer = setTimeout(() => {
        if (dialogRef.current) {
          const firstField = dialogRef.current.querySelector('input:not([type="hidden"]), select, textarea, button.miv-pb');
          if (firstField) {
            firstField.focus();
            if (firstField.select) firstField.select();
          }
        }
      }, 80);
      return () => clearTimeout(timer);
    }
  }, [dialogContent]);

  // When count stage opens, focus the first count input
  useEffect(() => {
    if (C?.stage === "count") {
      const timer = setTimeout(() => {
        const el = document.querySelector('.miv-cnt input, input.miv-cnt');
        el?.focus?.();
      }, 150);
      return () => clearTimeout(timer);
    }
  }, [C?.stage]);

  const toggleExpand = (unitId, sealChecked) => {
    setExpandedUnits(prev => {
      const current = prev[unitId] !== undefined ? prev[unitId] : !!sealChecked;
      return { ...prev, [unitId]: !current };
    });
  };

  const handleSetBoxCount = (count) => {
    const num = Math.max(1, Math.min(200, parseInt(count, 10) || 1));
    updateC(c => {
      const currentBoxes = c.boxes || [];
      const newBoxes = [];
      for (let i = 0; i < num; i++) {
        const boxNo = `BOX-${i + 1}`;
        const existing = currentBoxes.find(b => b.box_no === boxNo) || currentBoxes[i];
        if (existing) {
          newBoxes.push({ ...existing, box_no: boxNo });
        } else {
          newBoxes.push({
            box_no: boxNo, barcode: "", seal_no: "", gross_kg: 0, net_kg: 0,
            seal_checked: false, seal_ok: null, seal_at: null, counted: false, counted_at: null, lines: []
          });
        }
      }
      c.boxes = newBoxes;
    });
    toast(`Set consignment to ${num} box${num === 1 ? '' : 'es'}`);
  };

  const handleAddBox = () => {
    updateC(c => {
      const nextNum = (c.boxes || []).length + 1;
      const newBox = {
        box_no: `BOX-${nextNum}`, barcode: "", seal_no: "", gross_kg: 0, net_kg: 0,
        seal_checked: false, seal_ok: null, seal_at: null, counted: false, counted_at: null, lines: []
      };
      c.boxes = [...(c.boxes || []), newBox];
      setBoxCountInput(c.boxes.length);
    });
    toast("Added new box");
  };

  const handleRemoveBox = (boxNo) => {
    updateC(c => {
      if ((c.boxes || []).length <= 1) {
        toast("Must have at least one box");
        return;
      }
      c.boxes = c.boxes.filter(b => b.box_no !== boxNo);
      setBoxCountInput(c.boxes.length);
    });
  };

  const handleQrScan = (payload) => {
    if (!C || !C.boxes) return;
    const str = payload.trim();
    let targetBoxNo = null;

    try {
      if (str.startsWith('{')) {
        const parsed = JSON.parse(str);
        if (parsed.box_no) targetBoxNo = parsed.box_no;
        else if (parsed.pkg_no) targetBoxNo = `BOX-${String(parsed.pkg_no).padStart(3, '0')}`;
      }
    } catch (e) { }

    if (!targetBoxNo) {
      const pkgMatch = str.match(/PKG:(\d+)/i) || str.match(/BOX-(\d+)/i) || str.match(/\bBOX\s*#?\s*(\d+)\b/i);
      if (pkgMatch) {
        const num = parseInt(pkgMatch[1], 10);
        targetBoxNo = `BOX-${String(num).padStart(3, '0')}`;
      }
    }

    if (!targetBoxNo) {
      const exactBox = C.boxes.find(b => b.box_no.toLowerCase() === str.toLowerCase());
      if (exactBox) {
        targetBoxNo = exactBox.box_no;
      } else {
        const boxWithMat = C.boxes.find(b => b.lines.some(l => l.item_no.toLowerCase() === str.toLowerCase() || (l.description && l.description.toLowerCase().includes(str.toLowerCase()))));
        if (boxWithMat) {
          targetBoxNo = boxWithMat.box_no;
        } else if (C.boxes.length > 0) {
          targetBoxNo = selBox || C.boxes[0].box_no;
        }
      }
    }

    if (targetBoxNo) {
      const targetBox = C.boxes.find(b => b.box_no === targetBoxNo);
      if (targetBox) {
        setSelBox(targetBox.box_no);
        updateC(c => {
          const bx = c.boxes.find(x => x.box_no === targetBox.box_no);
          if (bx) {
            bx.counted = true;
            bx.counted_at = bx.counted_at || now();
            bx.lines.forEach(l => {
              if (Array.isArray(l.batches) && l.batches.length > 0) {
                l.batches.forEach(bt => {
                  bt.counted_qty = bt.packed_qty;
                  bt.touched = true;
                });
              } else {
                l.counted_qty = l.packed_qty;
                l.touched = true;
              }
            });
          }
        });
        setEcho({
          kind: "ok",
          text: `✓ QR Scanned: ${targetBox.box_no}`,
          sub: `Selected and quantities auto-filled from QR code.`
        });
        toast(`QR Scanned: ${targetBox.box_no} selected & quantities verified.`);
      }
    }
  };

  useEffect(() => {
    if (toastMessage) {
      const timer = setTimeout(() => setToastMessage(null), 3500);
      return () => clearTimeout(timer);
    }
  }, [toastMessage]);

  // Real warehouses/bins from Enterprise Structure master data, for the putaway step's
  // warehouse picker and bin autocomplete (BinField below) — replaces the old hardcoded
  // "RCV-STAGE"/"WH1" placeholder strings that were never tied to real data.
  useEffect(() => {
    const token = localStorage.getItem('auth_token');
    fetch('/api/mm/plants', { headers: { Authorization: `Bearer ${token}` } })
      .then(res => res.json())
      .then(data => setPlants(data.plants || (Array.isArray(data) ? data : [])))
      .catch(() => setPlants([]));

    fetch('/api/mm/warehouses', { headers: { Authorization: `Bearer ${token}` } })
      .then(res => res.json())
      .then(data => setWarehouses(data.warehouses || []))
      .catch(() => setWarehouses([]));

    fetch('/api/organization/countries', { headers: { Authorization: `Bearer ${token}` } })
      .then(res => res.json())
      .then(data => {
        const list = Array.isArray(data) ? data : (data.countries || []);
        if (list && list.length > 0) {
          const map = new Map();
          DEFAULT_COUNTRIES.forEach(c => map.set(c.code.toUpperCase(), c));
          list.forEach(c => {
            if (typeof c === 'string') {
              const code = getCountryCode(c);
              if (code && !map.has(code)) map.set(code, { name: c, code });
            } else if (c && (c.countryName || c.name || c.isoCode || c.code)) {
              const name = c.countryName || c.name || c.country || '';
              const code = (c.isoCode || c.code || getCountryCode(name)).toUpperCase();
              if (code && name) {
                map.set(code, { name, code });
              }
            }
          });
          const combined = Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
          setCountries(combined);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (warehouses.length > 0 && C && !C.receiving_warehouse) {
      const plant = C.plant || C.plant_code;
      const key = C.confirmation_control_key;
      if (plant === '2100' && (!key || !String(key).trim())) {
        updateC(c => { c.receiving_warehouse = '304'; });
      } else {
        const matched = warehouses.find(w => plant && w.plantCode === plant);
        if (matched) {
          updateC(c => { c.receiving_warehouse = matched.warehouseNo; });
        } else if (warehouses.length > 0) {
          updateC(c => { c.receiving_warehouse = warehouses[0].warehouseNo; });
        }
      }
    }
  }, [warehouses, C?.plant, C?.plant_code, C?.receiving_warehouse, C?.confirmation_control_key]);

  const toast = (msg) => setToastMessage(msg);
  const closeDialog = () => setDialogContent(null);

  // --- Core State Mutators ---
  const updateC = (updater) => {
    setC(prevC => {
      if (!prevC) return prevC;
      // Deep clone so React StrictMode or concurrent runs don't mutate state multiple times
      const nextC = JSON.parse(JSON.stringify(prevC));
      updater(nextC);

      // Auto-select warehouse if plant or doc type implies a specific one
      if (!nextC.receiving_warehouse) {
        const p = nextC.plant || nextC.plant_code;
        const key = nextC.confirmation_control_key;
        if (p === '2100' && (!key || !String(key).trim())) {
          nextC.receiving_warehouse = '304';
        } else if (warehouses.length > 0) {
          const matched = warehouses.find(w => p && w.plantCode === p);
          if (matched) nextC.receiving_warehouse = matched.warehouseNo;
        }
      }
      if (nextC.doc_type_code && !nextC.receiving_warehouse) {
        const p = nextC.plant || nextC.plant_code;
        const key = nextC.confirmation_control_key;
        if (nextC.doc_type_code === 'ZCON') nextC.receiving_warehouse = 'CN01';
        else if (p === '2100' && (!key || !String(key).trim())) nextC.receiving_warehouse = '304';
        else if (nextC.doc_type_code === 'ZFCP') nextC.receiving_warehouse = '302';
        else if (nextC.doc_type_code === 'ZFRM') nextC.receiving_warehouse = (p === '2100') ? '303' : '301';
      }

      return nextC;
    });
  };

  const goto = (stage) => updateC(c => c.stage = stage);

  // --- Initial Data Loading ---
  const adopt = (raw) => {
    const c = Object.assign({
      gate_entry_no: "", gate_in: "", vehicle_no: "", vehicle_type: "", driver: "",
      po_no: "", vendor_inv_no: "", vendor_no: "", vendor_name: "", order_date: "",
      packing_slip_no: "", packing_slip_date: "", location: "", receiving_warehouse: "",
      plant: "", plant_code: "",
      doc_type_code: "", doc_type_description: "", raw_material: false, boxes: [],
      has_discrepancy: false,
    }, raw || {});

    const initialBoxCount = (raw?.boxes && raw.boxes.length > 0) ? raw.boxes.length : (raw?.no_of_boxes || 1);
    setBoxCountInput(initialBoxCount);

    if (raw?.completed) {
      let restoredFromDetails = false;
      if (raw.inwardDetailsJson) {
        try {
          const parsed = typeof raw.inwardDetailsJson === 'string'
            ? JSON.parse(raw.inwardDetailsJson)
            : raw.inwardDetailsJson;
          if (parsed && typeof parsed === 'object' && Array.isArray(parsed.boxes) && parsed.boxes.length > 0) {
            Object.assign(c, parsed);
            c.completed = true;
            c.stage = "outcome";
            if (raw.decisionAction || raw.grnNumber) {
              c.decision = c.decision || {
                action: (raw.decisionAction === 'ACCEPT' || raw.grnNumber) ? 'accept' : 'reject',
                by: raw.processedBy || 'System',
                reason: raw.remarks || 'Completed Verification'
              };
            }
            if (raw.grnNumber && !c.inward) {
              c.inward = { grn_no: raw.grnNumber, at: 'Completed', units: sum(c.boxes, b => sum(b.lines, l => linePacked(l) || l.po_qty)) };
            }
            if (raw.rtvNumber && !c.rtv) {
              c.rtv = { rtv_no: raw.rtvNumber, at: 'Completed', boxes: c.boxes?.length || 1, vehicle: c.vehicle_no };
            }
            // Ensure all lines and batches have counted quantities and flags populated
            (c.boxes || []).forEach(b => {
              b.seal_checked = true;
              b.seal_ok = true;
              b.counted = true;
              (b.lines || []).forEach(l => {
                const lPkd = l.packed_qty != null ? l.packed_qty : (l.po_qty || 0);
                l.counted_qty = l.counted_qty != null ? l.counted_qty : lPkd;
                l.damaged = l.damaged || 0;
                if (Array.isArray(l.batches) && l.batches.length > 0) {
                  l.batches.forEach(bt => {
                    const btPkd = bt.packed_qty != null ? bt.packed_qty : (bt.qty != null ? bt.qty : lPkd);
                    bt.packed_qty = btPkd;
                    bt.counted_qty = bt.counted_qty != null ? bt.counted_qty : btPkd;
                    bt.damaged = bt.damaged || 0;
                    bt.bin = bt.bin || l.bin || "";
                  });
                }
              });
            });
            restoredFromDetails = true;
          }
        } catch (e) {
          console.warn("Failed to parse inwardDetailsJson in adopt", e);
        }
      }

      if (!restoredFromDetails) {
        c.boxes = (c.boxes || []).map((b, bi) => Object.assign({
          box_no: b.box_no || `BOX-${bi + 1}`, barcode: "", seal_no: b.seal_no || "", gross_kg: b.gross_kg || 0, net_kg: b.net_kg || 0,
          seal_checked: true, seal_ok: true, seal_at: null, counted: true, counted_at: null, lines: [],
        }, b, {
          lines: (b.lines || []).map((l, li) => {
            const lPacked = l.packed_qty != null ? l.packed_qty : (l.manifestQty != null ? l.manifestQty : (l.po_qty || 0));
            const lCounted = l.counted_qty != null ? l.counted_qty : lPacked;
            const mappedBatches = (Array.isArray(l.batches) && l.batches.length > 0)
              ? l.batches.map(bt => ({
                  ...bt,
                  batch_no: bt.batch_no || bt.batchNo || "",
                  packed_qty: bt.packed_qty != null ? bt.packed_qty : (bt.qty != null ? bt.qty : lPacked),
                  counted_qty: bt.counted_qty != null ? bt.counted_qty : (bt.packed_qty != null ? bt.packed_qty : (bt.qty != null ? bt.qty : lCounted)),
                  damaged: bt.damaged || 0,
                  bin: bt.bin || l.bin || "",
                  bin_splits: bt.bin_splits || [],
                  plant: bt.plant || l.plant || c.plant || "",
                  plant_code: bt.plant_code || l.plant_code || c.plant_code || "",
                  warehouse: bt.warehouse || l.warehouse || "",
                  touched: true,
                  unlisted: false
                }))
              : ((l.batch_no || l.batchNo) ? [{
                  batch_no: l.batch_no || l.batchNo,
                  packed_qty: lPacked,
                  counted_qty: lCounted,
                  damaged: l.damaged || 0,
                  bin: l.bin || "",
                  bin_splits: [],
                  plant: l.plant || c.plant || "",
                  plant_code: l.plant_code || c.plant_code || "",
                  warehouse: l.warehouse || "",
                  touched: true,
                  unlisted: false
                }] : null);

            return Object.assign({
              id: `${bi}-${li}`, item_no: l.item_no || "", description: l.description || "", uom: l.uom || "EA",
              po_qty: l.po_qty || 0, packed_qty: lPacked, counted_qty: lCounted, damaged: l.damaged || 0, remark: "",
              bin: l.bin || "", plant: l.plant || c.plant || "", plant_code: l.plant_code || c.plant_code || "", warehouse: l.warehouse || "",
              unlisted: false, touched: true, batches: mappedBatches
            }, l, { batches: mappedBatches });
          })
        }));
        c.stage = "outcome";
        c.decision = {
          action: (raw.decisionAction === 'ACCEPT' || raw.grnNumber) ? 'accept' : 'reject',
          by: raw.processedBy || 'System',
          reason: raw.remarks || 'Completed Verification'
        };
        if (raw.grnNumber) {
          c.inward = { grn_no: raw.grnNumber, at: 'Completed', units: sum(c.boxes, b => sum(b.lines, l => l.packed_qty || l.po_qty)) };
        }
        if (raw.rtvNumber) {
          c.rtv = { rtv_no: raw.rtvNumber, at: 'Completed', boxes: c.boxes.length, vehicle: c.vehicle_no };
        }
      }
    } else {
      // Auto-populate boxes and their lines from ASN packages / Gate Entry
      const rawBoxes = (c.boxes && c.boxes.length > 0) ? c.boxes : Array.from({ length: initialBoxCount }, (_, bi) => ({ box_no: `BOX-${bi + 1}` }));
      c.boxes = rawBoxes.map((b, bi) => {
        let linesSource = b.lines;
        if ((!linesSource || linesSource.length === 0) && (b.contents_json || b.contentsJson)) {
          try {
            const parsed = typeof (b.contents_json || b.contentsJson) === 'string'
              ? JSON.parse(b.contents_json || b.contentsJson)
              : (b.contents_json || b.contentsJson);
            if (Array.isArray(parsed) && parsed.length > 0) {
              linesSource = parsed.map((m, mi) => ({
                id: m.id || `${bi}-${mi}`,
                item_no: m.part || '',
                description: m.desc || '',
                uom: m.uom || 'EA',
                packed_qty: m.qty || 0,
                po_qty: m.qty || 0,
                batch_no: (m.batch && m.batch !== '-' && m.batch !== 'null') ? String(m.batch).trim() : '',
                is_batch_material: Boolean(m.batch && m.batch !== '-' && m.batch !== 'null'),
                lineIndex: m.lineIndex,
                lineKey: m.lineKey
              }));
            }
          } catch (e) {}
        }
        const existingLines = (linesSource && linesSource.length > 0) ? linesSource.map((l, li) => {
          const linePlant = l.plant || l.plant_code || c.plant || c.plant_code || "";
          const lineConfKey = l.confirmation_control_key != null ? l.confirmation_control_key : c.confirmation_control_key;
          const defaultWh = resolveDefaultWarehouse(linePlant, lineConfKey);
          const lineWh = l.warehouse || defaultWh;

          const line = {
            id: l.id || `${bi}-${li}`,
            asn_item_id: l.asn_item_id || l.id,
            item_no: l.item_no || l.itemNo || "",
            description: l.description || "",
            uom: l.uom || "EA",
            confirmation_control_key: lineConfKey,
            po_qty: l.po_qty != null ? l.po_qty : (l.poQty != null ? l.poQty : 0),
            packed_qty: l.packed_qty != null ? l.packed_qty : (l.manifestQty != null ? l.manifestQty : 0),
            overdelivery_tolerance: l.overdelivery_tolerance != null ? l.overdelivery_tolerance : (l.overdeliveryTolerance != null ? l.overdeliveryTolerance : 0),
            underdelivery_tolerance: l.underdelivery_tolerance != null ? l.underdelivery_tolerance : (l.underdeliveryTolerance != null ? l.underdeliveryTolerance : 0),
            unlimited_overdelivery: l.unlimited_overdelivery != null ? l.unlimited_overdelivery : !!l.unlimitedOverdelivery,
            already_shipped_qty: l.already_shipped_qty != null ? l.already_shipped_qty : (l.alreadyShippedQty || 0),
            max_allowed_qty: l.max_allowed_qty !== undefined ? l.max_allowed_qty : l.maxAllowedQty,
            counted_qty: 0,
            damaged: 0,
            remark: "",
            bin: (l.bin && l.bin !== 'TL01') ? l.bin : "",
            bin_splits: l.bin_splits || [],
            plant: linePlant,
            plant_code: linePlant,
            warehouse: lineWh,
            unlisted: false,
            touched: false,
            batches: null,
            is_batch_material: Boolean(l.is_batch_material || l.isBatchMaterial || l.batch_no || l.batchNo),
            batch_no: l.batch_no || l.batchNo || ""
          };

          if (Array.isArray(l.batches) && l.batches.length) {
            line.batches = l.batches.map(bt => ({
              batch_no: bt.batch_no || bt.batchNo || "",
              packed_qty: bt.packed_qty != null ? bt.packed_qty : (bt.qty != null ? bt.qty : 0),
              counted_qty: 0,
              damaged: 0,
              remark: "",
              bin: (bt.bin && bt.bin !== 'TL01') ? bt.bin : "",
              bin_splits: bt.bin_splits || [],
              plant: bt.plant || linePlant,
              plant_code: bt.plant_code || linePlant,
              warehouse: bt.warehouse || lineWh,
              touched: false,
              unlisted: false
            }));
            line.packed_qty = sum(line.batches, x => x.packed_qty);
          } else if (line.is_batch_material && (line.batch_no || l.batch_heat_number || l.batchHeatNumber)) {
            const bNo = line.batch_no || l.batch_heat_number || l.batchHeatNumber;
            line.batches = [{
              batch_no: bNo,
              packed_qty: line.packed_qty || 0,
              counted_qty: 0,
              damaged: 0,
              remark: "",
              bin: line.bin || "",
              bin_splits: [],
              plant: linePlant,
              plant_code: linePlant,
              warehouse: lineWh,
              touched: false,
              unlisted: false
            }];
          }
          return line;
        }) : [];

        return {
          box_no: b.box_no || `BOX-${bi + 1}`,
          barcode: b.barcode || "",
          seal_no: b.seal_no || "",
          pack_type: b.pack_type || 'box',
          parent_pack_id: b.parent_pack_id || '',
          gross_kg: b.gross_kg || 0,
          net_kg: b.net_kg || 0,
          length: b.length || 0,
          height: b.height || 0,
          breadth: b.breadth || 0,
          seal_checked: false,
          seal_ok: null,
          seal_status: null,
          seal_at: null,
          counted: false,
          counted_at: null,
          lines: existingLines
        };
      });
      c.packaging_units = (raw?.packaging_units && raw.packaging_units.length > 0)
        ? raw.packaging_units.map(pu => ({
            ...pu,
            seal_checked: false,
            seal_ok: null,
            seal_status: null,
            seal_at: null
          }))
        : c.boxes.map(b => ({
            id: b.id || b.box_no,
            unit_id: b.box_no,
            pack_type: 'box',
            parent_pack_id: '',
            level: 3,
            seal_no: b.seal_no,
            gross_kg: b.gross_kg,
            net_kg: b.net_kg,
            length: b.length,
            height: b.height,
            breadth: b.breadth,
            seal_checked: false,
            seal_ok: null,
            seal_status: null,
            seal_at: null
          }));
      c.stage = "seal"; c.hold = null; c.approval = null; c.vendor_share = null;
      c.auto_approved = null; c.decision = null; c.inward = null; c.rtv = null;
      c.gate_entry_id = raw?.gate_entry_id || gateEntryId;
      c.workflow_request_id = raw?.workflow_request_id || null;
      c.gate_entry_decision = raw?.gate_entry_decision || null;
      c.hold_reason = raw?.hold_reason || null;
      c.approval_accepted = !!raw?.approval_accepted;
    }

    setC(c);
    setSelBox(c.boxes?.[0]?.box_no || null);
    setEcho({ kind: "idle", text: raw?.completed ? "Completed summary." : "Consignment loaded.", sub: raw?.completed ? "Verification already processed." : `${c.boxes.length} boxes. Verify every seal before opening anything.` });
  };

  useEffect(() => {
    if (gateEntryId) {
      setLoading(true);
      fetch(`/api/employee/material-inward/${gateEntryId}`)
        .then(res => res.json())
        .then(data => {
          setLoading(false);
          const raw = {
            gate_entry_id: gateEntryId,
            workflow_request_id: data.workflowRequestId,
            gate_entry_decision: data.gateEntryDecision,
            hold_reason: data.holdReason,
            approval_accepted: !!data.approvalAccepted || (data.gateEntryDecision === 'ALLOW'),
            gate_entry_no: data.gateEntryNo,
            gate_in: data.gateIn,
            vehicle_no: data.vehicleNo || "N/A",
            vehicle_type: "N/A",
            driver: "Unknown",
            po_no: data.poReference,
            vendor_inv_no: data.invoiceNo,
            vendor_no: data.vendorCode,
            vendor_name: data.vendorName,
            order_date: data.poDate,
            packing_slip_no: data.packingSlipNo,
            packing_slip_date: data.packingSlipDate,
            location: data.destination || "WH1",
            plant: data.plant || data.plantCode || "",
            plant_code: data.plantCode || data.plant || "",
            doc_type_code: data.docTypeCode || "",
            doc_type_description: data.docTypeDescription || "",
            raw_material: !!data.rawMaterial,
            confirmation_control_key: data.confirmationControlKey || "",
            completed: !!data.completed,
            decisionAction: data.decisionAction,
            processedBy: data.processedBy,
            grnNumber: data.grnNumber,
            rtvNumber: data.rtvNumber,
            remarks: data.remarks,
            inwardDetailsJson: data.inwardDetailsJson,
            declared_packages: data.declaredPackages,
            counted_packages: data.countedPackages,
            has_discrepancy: !!data.hasDiscrepancy,
            packaging_units: (data.packagingUnits && data.packagingUnits.length > 0) ? data.packagingUnits.map(pu => ({
              id: pu.id,
              unit_id: pu.unitId || pu.boxNo,
              pack_type: (pu.packType || 'box').toLowerCase(),
              parent_pack_id: pu.parentPackId || '',
              level: pu.level || (pu.packType === 'pallet' ? 1 : (pu.packType === 'carton' ? 2 : 3)),
              seal_no: pu.manifestSeal,
              gross_kg: pu.grossWeight || 0,
              net_kg: pu.netWeight || (pu.weight && pu.weight !== "N/A" ? parseFloat(pu.weight) : 0),
              length: pu.length || 0,
              height: pu.height || 0,
              breadth: pu.breadth || 0,
              seal_checked: false,
              seal_ok: null,
              seal_status: null,
              seal_at: null
            })) : [],
            boxes: data.boxes ? data.boxes.map(b => {
              let lines = [];
              if (b.lines && b.lines.length > 0) {
                lines = b.lines.map(l => ({
                  id: l.id,
                  asn_item_id: l.asn_item_id || l.id,
                  item_no: l.itemNo || l.item_no,
                  description: l.description,
                  uom: l.uom || "EA",
                  po_qty: l.poQty != null ? l.poQty : (l.po_qty != null ? l.po_qty : l.manifestQty),
                  packed_qty: l.manifestQty != null ? l.manifestQty : (l.packed_qty != null ? l.packed_qty : 0),
                  overdelivery_tolerance: l.overdeliveryTolerance != null ? l.overdeliveryTolerance : 0,
                  underdelivery_tolerance: l.underdeliveryTolerance != null ? l.underdeliveryTolerance : 0,
                  unlimited_overdelivery: !!l.unlimitedOverdelivery,
                  already_shipped_qty: l.alreadyShippedQty || 0,
                  max_allowed_qty: l.maxAllowedQty,
                  bin: (l.bin && l.bin !== 'TL01') ? l.bin : "",
                  plant: l.plant || l.plantCode || data.plant || data.plantCode || "",
                  plant_code: l.plantCode || l.plant || data.plantCode || data.plant || "",
                  confirmation_control_key: l.confirmationControlKey || data.confirmationControlKey || "",
                  country_of_origin: getCountryCode(l.countryOfOrigin || l.country_of_origin || l.originCountry || "") || (l.countryOfOrigin || l.country_of_origin || l.originCountry || ""),
                  material_type: l.materialType || l.material_type || "",
                  is_batch_material: Boolean(l.isBatchMaterial || l.is_batch_material || l.batchNo || l.batch_no || (l.batches && l.batches.length > 0)),
                  batch_no: l.batchNo || l.batch_no || (l.batches && l.batches[0] ? (l.batches[0].batchNo || l.batches[0].batch_no) : ""),
                  lineIndex: l.lineIndex,
                  lineKey: l.lineKey,
                  batches: l.batches ? l.batches.map(bt => ({
                    batch_no: bt.batchNo || bt.batch_no,
                    packed_qty: bt.qty != null ? bt.qty : (bt.packed_qty != null ? bt.packed_qty : 0),
                    bin: (bt.bin && bt.bin !== 'TL01') ? bt.bin : "",
                    plant: bt.plant || bt.plantCode || l.plant || l.plantCode || data.plant || data.plantCode || "",
                    plant_code: bt.plantCode || bt.plant || l.plantCode || l.plant || data.plantCode || data.plant || "",
                    confirmation_control_key: bt.confirmationControlKey || l.confirmationControlKey || data.confirmationControlKey || "",
                    country_of_origin: getCountryCode(bt.countryOfOrigin || bt.country_of_origin || l.countryOfOrigin || l.country_of_origin || l.originCountry || "") || (bt.countryOfOrigin || bt.country_of_origin || l.countryOfOrigin || l.country_of_origin || l.originCountry || ""),
                    material_type: bt.materialType || bt.material_type || l.materialType || l.material_type || ""
                  })) : ((l.batchNo || l.batch_no) ? [{
                    batch_no: l.batchNo || l.batch_no,
                    packed_qty: l.manifestQty != null ? l.manifestQty : (l.packed_qty != null ? l.packed_qty : 0),
                    bin: (l.bin && l.bin !== 'TL01') ? l.bin : "",
                    plant: l.plant || l.plantCode || data.plant || data.plantCode || "",
                    plant_code: l.plantCode || l.plant || data.plantCode || data.plant || "",
                    confirmation_control_key: l.confirmationControlKey || data.confirmationControlKey || "",
                    country_of_origin: getCountryCode(l.countryOfOrigin || l.country_of_origin || l.originCountry || "") || (l.countryOfOrigin || l.country_of_origin || l.originCountry || ""),
                    material_type: l.materialType || l.material_type || ""
                  }] : null)
                }));
              } else if (b.contentsJson || b.contents_json) {
                try {
                  const parsed = typeof (b.contentsJson || b.contents_json) === 'string'
                    ? JSON.parse(b.contentsJson || b.contents_json)
                    : (b.contentsJson || b.contents_json);
                  if (Array.isArray(parsed) && parsed.length > 0) {
                    lines = parsed.map((m, mi) => {
                      const mBatch = (m.batch && m.batch !== '-' && m.batch !== 'null') ? String(m.batch).trim() : '';
                      const isBatched = !!mBatch;
                      const linePlant = data.plant || data.plantCode || '';
                      return {
                        id: m.id || `${b.boxNo || b.box_no || 'BOX'}-${mi}`,
                        asn_item_id: m.id || `${b.boxNo || b.box_no || 'BOX'}-${mi}`,
                        item_no: m.part || '',
                        description: m.desc || '',
                        uom: m.uom || 'EA',
                        po_qty: m.qty || 0,
                        packed_qty: m.qty || 0,
                        overdelivery_tolerance: 0,
                        underdelivery_tolerance: 0,
                        unlimited_overdelivery: false,
                        already_shipped_qty: 0,
                        max_allowed_qty: m.qty || 0,
                        bin: '',
                        plant: linePlant,
                        plant_code: linePlant,
                        confirmation_control_key: data.confirmationControlKey || '',
                        country_of_origin: 'IN',
                        material_type: '',
                        is_batch_material: isBatched,
                        batch_no: mBatch,
                        lineIndex: m.lineIndex,
                        lineKey: m.lineKey,
                        batches: isBatched ? [{
                          batch_no: mBatch,
                          packed_qty: m.qty || 0,
                          bin: '',
                          plant: linePlant,
                          plant_code: linePlant,
                          confirmation_control_key: data.confirmationControlKey || '',
                          country_of_origin: 'IN',
                          material_type: ''
                        }] : null
                      };
                    });
                  }
                } catch (e) {
                  console.error('Failed to parse box contents_json', e);
                }
              }

              return {
                box_no: b.boxNo || b.box_no,
                seal_no: b.manifestSeal || b.seal_no,
                pack_type: b.packType || b.pack_type || 'box',
                parent_pack_id: b.parentPackId || b.parent_pack_id || '',
                gross_kg: b.grossWeight || b.gross_kg || 0,
                net_kg: b.netWeight || b.net_kg || (b.weight && b.weight !== "N/A" ? parseFloat(b.weight) : 0),
                length: b.length || 0,
                height: b.height || 0,
                breadth: b.breadth || 0,
                contents_json: b.contentsJson || b.contents_json || '',
                lines
              };
            }) : [],
            original_boxes: data.boxes ? data.boxes.map(b => ({
              box_no: b.boxNo,
              seal_no: b.manifestSeal,
              lines: b.lines ? b.lines.map(l => ({
                item_no: l.itemNo,
                po_qty: l.poQty || l.manifestQty,
                packed_qty: l.manifestQty,
                overdelivery_tolerance: l.overdeliveryTolerance != null ? l.overdeliveryTolerance : 0,
                underdelivery_tolerance: l.underdeliveryTolerance != null ? l.underdeliveryTolerance : 0,
                unlimited_overdelivery: !!l.unlimitedOverdelivery,
                already_shipped_qty: l.alreadyShippedQty || 0,
                max_allowed_qty: l.maxAllowedQty,
                confirmation_control_key: l.confirmationControlKey || data.confirmationControlKey || "",
                batches: l.batches
              })) : []
            })) : [],
            asnItems: (data.asnItems || []).map(item => ({
              ...item,
              overdelivery_tolerance: item.overdeliveryTolerance != null ? item.overdeliveryTolerance : 0,
              underdelivery_tolerance: item.underdeliveryTolerance != null ? item.underdeliveryTolerance : 0,
              unlimited_overdelivery: !!item.unlimitedOverdelivery,
              already_shipped_qty: item.alreadyShippedQty || 0,
              max_allowed_qty: item.maxAllowedQty,
              plant: item.plant || item.plantCode || data.plant || data.plantCode || "",
              plant_code: item.plantCode || item.plant || data.plantCode || data.plant || "",
              confirmation_control_key: item.confirmationControlKey || data.confirmationControlKey || "",
            }))
          };
          adopt(raw);
        })
        .catch(err => {
          console.error("Failed to fetch details from API", err);
          setLoading(false);
        });
    } else {
      setLoading(false);
    }
  }, [gateEntryId]);

  const clearConsignment = () => {
    setDialogContent({
      title: "Clear this consignment?",
      body: <div className="miv-danger">Everything recorded so far is discarded — seals, counts, the hold and any decision. Export first if you need it.</div>,
      buttons: [
        { label: "Keep it", onClick: closeDialog },
        { label: "Clear", cls: "warn", onClick: () => { setC(null); setSelBox(null); setEcho({ kind: "idle", text: "Ready.", sub: "" }); closeDialog(); } }
      ]
    });
  };

  if (loading) {
    return (
      <div className="miv-pane p-4" style={{ backgroundColor: 'transparent' }}>
        <PageHeader onBack={onBack} title="Material inward verification" />
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '320px' }}>
          <div style={{
            width: '42px',
            height: '42px',
            border: '4px solid #e5e7eb',
            borderTop: '4px solid #059669',
            borderRadius: '50%',
            animation: 'miv-spin 0.9s linear infinite'
          }}></div>
          <style>{`@keyframes miv-spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }`}</style>
          <div style={{ marginTop: '16px', color: '#4b5563', fontSize: '14px', fontWeight: 500 }}>
            Loading material inward verification details...
          </div>
        </div>
      </div>
    );
  }

  if (!C) {
    return (
      <div className="miv-pane p-4" style={{ backgroundColor: 'transparent' }}>
        <PageHeader onBack={onBack} title="Material inward verification" />
        <div className="miv-empty">No consignment loaded for this gate entry.</div>
        {toastMessage && <div className="miv-toast">{toastMessage}</div>}
        {dialogContent && (
          <div className="miv-dlg">
            <div className="miv-dlg-in">
              <header><h2>{dialogContent.title}</h2></header>
              <div className="miv-body">{dialogContent.body}</div>
              <footer>
                {dialogContent.buttons.map((b, i) => (
                  <button key={i} className={`miv-pb ${b.cls || ""}`} onClick={b.onClick}>{b.label}</button>
                ))}
              </footer>
            </div>
          </div>
        )}
      </div>
    );
  }

  // --- Derived State & Helpers ---
  const allLines = () => {
    const list = [];
    C.boxes.forEach(box => box.lines.forEach(line => list.push({ box, line })));
    return list;
  };

  const isBatched = (l) => Array.isArray(l.batches) && l.batches.length > 0;

  const linePacked = (l) => isBatched(l) ? sum(l.batches, x => x.packed_qty) : l.packed_qty;

  const lineState = (l) => {
    const ctd = isBatched(l) ? sum(l.batches, x => x.counted_qty) : l.counted_qty;
    const dmg = isBatched(l) ? sum(l.batches, x => x.damaged) : l.damaged;
    const pkd = linePacked(l);
    return {
      po: l.po_qty, packed: pkd, counted: ctd, damaged: dmg,
      accepted: Math.max(0, ctd - dmg), vsSlip: ctd - pkd, vsPO: pkd - l.po_qty,
      touched: isBatched(l) ? l.batches.some(x => x.touched) : l.touched,
    };
  };

  const getAggregatedLines = () => {
    const agg = {};
    // Start with all ASN items so we catch items that were expected but not counted at all
    (C.asnItems || []).forEach(item => {
      const key = item.itemNo;
      if (!agg[key]) {
        agg[key] = {
          item_no: item.itemNo,
          description: item.description,
          uom: item.uom,
          po_qty: item.poQty || item.manifestQty || 0,
          packed_qty: item.manifestQty || 0,
          counted_qty: 0,
          damaged: 0,
          unlisted: false,
          boxes: []
        };
      } else {
        agg[key].po_qty += (item.poQty || item.manifestQty || 0);
        agg[key].packed_qty += (item.manifestQty || 0);
      }
    });

    C.boxes.forEach(b => {
      b.lines.forEach(l => {
        const ctd = isBatched(l) ? sum(l.batches, x => x.counted_qty) : l.counted_qty;
        const dmg = isBatched(l) ? sum(l.batches, x => x.damaged) : l.damaged;

        const key = l.item_no;
        if (!agg[key]) {
          agg[key] = {
            item_no: l.item_no, description: l.description, uom: l.uom,
            po_qty: l.po_qty, packed_qty: l.packed_qty || l.po_qty, counted_qty: 0, damaged: 0,
            unlisted: true, boxes: []
          };
        }
        agg[key].counted_qty += ctd;
        agg[key].damaged += dmg;
        if (!agg[key].boxes.includes(b.box_no)) agg[key].boxes.push(b.box_no);
      });
    });

    return Object.values(agg).map(l => {
      const vsSlip = l.counted_qty - l.packed_qty;
      const vsPO = l.packed_qty - l.po_qty;
      return { ...l, vsSlip, vsPO };
    });
  };

  const summary = () => {
    const s = { countedUnits: 0, expectedUnits: 0, matched: 0, short: 0, excess: 0, damaged: 0, unlisted: 0, poIssues: 0, sealBroken: 0 };

    const sealUnits = (C.packaging_units && C.packaging_units.length > 0) ? C.packaging_units : C.boxes;
    sealUnits.forEach(b => {
      if (b.seal_ok === false) s.sealBroken++;
    });

    getAggregatedLines().forEach(l => {
      s.countedUnits += l.counted_qty;
      s.expectedUnits += l.packed_qty;
      s.damaged += l.damaged;

      if (l.unlisted) s.unlisted++;
      else if (l.vsSlip < 0) s.short++;
      else if (l.vsSlip > 0) s.excess++;
      else s.matched++;

      if (!l.unlisted && l.vsPO !== 0) s.poIssues++;
    });

    return s;
  };

  // --- Handlers ---
  const handleDamageApprovalSubmit = async (damagedCount) => {
    const cnt = damagedCount || C.boxes.filter(x => x.seal_status === 'damaged').length;
    try {
      setLoading(true);
      const res = await fetch(`/api/employee/material-inward/${C.gate_entry_id || gateEntryId}/damage-approval`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          damagedCount: cnt,
          remark: `${cnt} box(es) have been damaged`
        })
      });
      const data = await res.json();
      setLoading(false);
      if (data.success || data.workflowRequestId) {
        updateC(c => {
          c.workflow_request_id = data.workflowRequestId;
          c.gate_entry_decision = data.status || 'PENDING_APPROVAL';
          c.hold_reason = `${cnt} box(es) have been damaged`;
        });
        toast(`Submitted to Gate Entry Approval Workflow (Request #${data.workflowRequestId})`);
        setDialogContent({
          title: "Gate Entry Approval Submitted",
          body: (
            <div>
              <div className="miv-good" style={{ marginBottom: '12px' }}>
                Workflow Request <b>#{data.workflowRequestId}</b> created successfully.
              </div>
              <p style={{ fontSize: '13px', color: '#4b5563', lineHeight: '1.5' }}>
                Description: "<b>{cnt} box(es) have been damaged</b>".<br />
                The consignment is held in <b>PENDING_APPROVAL</b> status until approved in Gate Entry Approval Workflow (ID: 17).
              </p>
            </div>
          ),
          buttons: [
            {
              label: "Check Approval Status",
              cls: "go",
              onClick: () => {
                closeDialog();
                handleCheckApprovalStatus();
              }
            },
            { label: "Close", onClick: closeDialog }
          ]
        });
      } else {
        toast(data.message || "Failed to submit damage approval");
      }
    } catch (e) {
      setLoading(false);
      console.error(e);
      toast("Error submitting damage approval to workflow");
    }
  };

  const handleCheckApprovalStatus = async () => {
    try {
      setLoading(true);
      const res = await fetch(`/api/employee/material-inward/${C.gate_entry_id || gateEntryId}/approval-status`);
      const data = await res.json();
      setLoading(false);

      if (data.approved || data.decision === 'ALLOW') {
        updateC(c => {
          c.approval_accepted = true;
          c.gate_entry_decision = 'ALLOW';
          c.stage = "count";
          c.seals_done_at = now();
        });
        if (!selBox && C.boxes.length > 0) {
          setSelBox(C.boxes[0].box_no);
        }
        setEcho({ kind: "ok", text: "Approval Accepted!", sub: "Gate Entry damage approved. You can proceed with counting." });
        toast("Approval accepted! Proceeding to Count phase.");
        closeDialog();
      } else {
        toast(`Status: ${data.status || 'PENDING_APPROVAL'}. Workflow approval is required to proceed.`);
        setDialogContent({
          title: "Gate Entry Approval Status",
          body: (
            <div>
              <div className="miv-warnbox" style={{ marginBottom: '12px' }}>
                Status: <b>{data.status || 'PENDING_APPROVAL'}</b> (Decision: {data.decision || 'PENDING_APPROVAL'})
              </div>
              <p style={{ fontSize: '13px', color: '#4b5563', lineHeight: '1.5' }}>
                Workflow Request <b>#{data.workflowRequestId || C.workflow_request_id}</b> has not been approved yet.
                Please approve it in the Workflow Portal (ID: 17) before proceeding.
              </p>
            </div>
          ),
          buttons: [
            {
              label: "Re-check Status",
              cls: "go",
              onClick: () => {
                closeDialog();
                handleCheckApprovalStatus();
              }
            },
            { label: "Close", onClick: closeDialog }
          ]
        });
      }
    } catch (e) {
      setLoading(false);
      console.error(e);
      toast("Error checking approval status");
    }
  };

  const handleAddBinSplit = (line, currentWh) => {
    updateC(c => {
      const bx = c.boxes.find(x => x.box_no === selBox);
      if (!bx) return;
      const ln = bx.lines.find(x => x.id === line.id);
      if (!ln) return;
      const wh = currentWh || ln.warehouse || '';
      if (!Array.isArray(ln.bin_splits) || ln.bin_splits.length === 0) {
        const currentQty = ln.counted_qty != null ? ln.counted_qty : (ln.packed_qty || 0);
        const currentBin = ln.bin || '';
        ln.bin_splits = [
          { id: 'bs-' + Date.now() + '-1', bin: currentBin, warehouse: wh, qty: currentQty },
          { id: 'bs-' + Date.now() + '-2', bin: '', warehouse: wh, qty: 0 }
        ];
        ln.bin = currentBin;
      } else {
        ln.bin_splits.push({
          id: 'bs-' + Date.now() + '-' + (ln.bin_splits.length + 1),
          bin: '',
          warehouse: wh,
          qty: 0
        });
      }
      ln.touched = true;
    });
  };
  const addFirstBinSplit = handleAddBinSplit;
  const appendBinSplit = handleAddBinSplit;

  const removeBinSplit = (line, splitIndex) => {
    updateC(c => {
      const bx = c.boxes.find(x => x.box_no === selBox);
      if (!bx) return;
      const ln = bx.lines.find(x => x.id === line.id);
      if (!ln || !Array.isArray(ln.bin_splits)) return;
      ln.bin_splits.splice(splitIndex, 1);
      const packed = ln.packed_qty || 0;
      if (ln.bin_splits.length === 1) {
        ln.bin = ln.bin_splits[0].bin || '';
        ln.counted_qty = ln.bin_splits[0].qty || 0;
        ln.bin_splits = null;
      } else if (ln.bin_splits.length === 0) {
        ln.bin_splits = null;
      } else {
        ln.bin = ln.bin_splits.map(s => s.bin).filter(Boolean).join(', ');
        ln.counted_qty = sum(ln.bin_splits, s => s.qty || 0);
      }
      ln.damaged = Math.max(0, packed - (ln.counted_qty || 0));
      ln.touched = true;
    });
  };

  const getMaxCountableForLine = (line, currentBoxNo) => {
    if (!line) return Infinity;
    const isUnlim = !!line.unlimited_overdelivery;
    if (isUnlim) return Infinity;
    const poQ = line.po_qty || 0;
    const overTol = line.overdelivery_tolerance || 0;
    const prevShipped = line.already_shipped_qty || 0;
    const maxTotal = poQ > 0 ? (poQ * (1 + overTol / 100)) : (line.packed_qty || 0);
    const maxAllowedConsignment = Math.max(0, maxTotal - prevShipped);

    let countedOtherBoxes = 0;
    (C?.boxes || []).forEach(b => {
      if (b.box_no !== currentBoxNo) {
        (b.lines || []).forEach(otherL => {
          if ((otherL.item_no || otherL.itemNo) === (line.item_no || line.itemNo)) {
            const otherCtd = isBatched(otherL) ? sum(otherL.batches, x => x.counted_qty) : (otherL.counted_qty || 0);
            countedOtherBoxes += otherCtd;
          }
        });
      }
    });

    return Math.max(0, maxAllowedConsignment - countedOtherBoxes);
  };

  const handleLineCountedChange = (line, val) => {
    updateC(c => {
      const bx = c.boxes.find(x => x.box_no === selBox);
      if (!bx) return;
      const ln = bx.lines.find(x => x.id === line.id);
      if (!ln) return;
      const maxForThis = getMaxCountableForLine(ln, selBox);
      const parsedVal = Math.max(0, +val || 0);
      let ctd = parsedVal;
      if (maxForThis !== Infinity && parsedVal > maxForThis) {
        ctd = maxForThis;
        toast(`Cannot exceed overdelivery tolerance (${ln.overdelivery_tolerance || 0}%). Max allowed is ${maxForThis} ${ln.uom || 'EA'}`);
      }
      const packed = ln.packed_qty || 0;
      const dmg = Math.max(0, packed - ctd);
      ln.counted_qty = ctd;
      ln.damaged = dmg;
      if (Array.isArray(ln.bin_splits) && ln.bin_splits.length > 0) {
        ln.bin_splits[0].qty = ctd;
        for (let i = 1; i < ln.bin_splits.length; i++) {
          ln.bin_splits[i].qty = 0;
        }
      }
      ln.touched = true;
    });
  };

  const handleLineDamagedChange = (line, val) => {
    updateC(c => {
      const bx = c.boxes.find(x => x.box_no === selBox);
      if (!bx) return;
      const ln = bx.lines.find(x => x.id === line.id);
      if (!ln) return;
      const packed = ln.packed_qty || 0;
      const dmg = Math.min(packed, Math.max(0, +val || 0));
      const ctd = Math.max(0, packed - dmg);
      ln.damaged = dmg;
      ln.counted_qty = ctd;
      if (dmg > 0) {
        ln.damaged_warehouse = ln.damaged_warehouse || ln.warehouse;
      }
      if (Array.isArray(ln.bin_splits) && ln.bin_splits.length > 0) {
        let remaining = ctd;
        for (let i = 0; i < ln.bin_splits.length; i++) {
          const currentBinQty = ln.bin_splits[i].qty || 0;
          const allocated = Math.min(currentBinQty, remaining);
          ln.bin_splits[i].qty = allocated;
          remaining -= allocated;
        }
        if (remaining > 0) {
          ln.bin_splits[0].qty = (ln.bin_splits[0].qty || 0) + remaining;
        }
      }
      ln.touched = true;
    });
  };

  const handleLineBinSplitQtyChange = (line, splitIndex, val) => {
    updateC(c => {
      const bx = c.boxes.find(x => x.box_no === selBox);
      if (!bx) return;
      const ln = bx.lines.find(x => x.id === line.id);
      if (!ln || !Array.isArray(ln.bin_splits) || !ln.bin_splits[splitIndex]) return;
      const packed = ln.packed_qty || 0;
      let otherSum = 0;
      for (let i = 0; i < ln.bin_splits.length; i++) {
        if (i !== splitIndex) otherSum += (ln.bin_splits[i].qty || 0);
      }
      const maxForThis = Math.max(0, packed - otherSum);
      const parsedVal = Math.max(0, +val || 0);
      const finalVal = Math.min(maxForThis, parsedVal);
      ln.bin_splits[splitIndex].qty = finalVal;
      ln.counted_qty = otherSum + finalVal;
      ln.damaged = Math.max(0, packed - ln.counted_qty);
      if (ln.damaged > 0) {
        ln.damaged_warehouse = ln.damaged_warehouse || ln.warehouse;
      }
      ln.touched = true;
    });
  };

  const handleAddBinSplitForBatch = (line, batchObj, currentWh) => {
    updateC(c => {
      const bx = c.boxes.find(x => x.box_no === selBox);
      if (!bx) return;
      const ln = bx.lines.find(x => x.id === line.id);
      if (!ln) return;
      const bt = (ln.batches || []).find(x => x.batch_no === batchObj.batch_no);
      if (!bt) return;
      const wh = currentWh || bt.warehouse || ln.warehouse || '';
      if (!Array.isArray(bt.bin_splits) || bt.bin_splits.length === 0) {
        const currentQty = bt.counted_qty != null ? bt.counted_qty : (bt.packed_qty || 0);
        const currentBin = bt.bin || '';
        bt.bin_splits = [
          { id: 'bs-' + Date.now() + '-1', bin: currentBin, warehouse: wh, qty: currentQty },
          { id: 'bs-' + Date.now() + '-2', bin: '', warehouse: wh, qty: 0 }
        ];
        bt.bin = currentBin;
      } else {
        bt.bin_splits.push({
          id: 'bs-' + Date.now() + '-' + (bt.bin_splits.length + 1),
          bin: '',
          warehouse: wh,
          qty: 0
        });
      }
      bt.touched = true;
    });
  };
  const addFirstBinSplitForBatch = handleAddBinSplitForBatch;
  const appendBinSplitForBatch = handleAddBinSplitForBatch;

  const removeBinSplitForBatch = (line, batchObj, splitIndex) => {
    updateC(c => {
      const bx = c.boxes.find(x => x.box_no === selBox);
      if (!bx) return;
      const ln = bx.lines.find(x => x.id === line.id);
      if (!ln) return;
      const bt = (ln.batches || []).find(x => x.batch_no === batchObj.batch_no);
      if (!bt || !Array.isArray(bt.bin_splits)) return;
      bt.bin_splits.splice(splitIndex, 1);
      const packed = bt.packed_qty || 0;
      if (bt.bin_splits.length === 1) {
        bt.bin = bt.bin_splits[0].bin || '';
        bt.counted_qty = bt.bin_splits[0].qty || 0;
        bt.bin_splits = null;
      } else if (bt.bin_splits.length === 0) {
        bt.bin_splits = null;
      } else {
        bt.bin = bt.bin_splits.map(s => s.bin).filter(Boolean).join(', ');
        bt.counted_qty = sum(bt.bin_splits, s => s.qty || 0);
      }
      bt.damaged = Math.max(0, packed - (bt.counted_qty || 0));
      bt.touched = true;
    });
  };

  const handleBatchCountedChange = (line, batchObj, val) => {
    updateC(c => {
      const bx = c.boxes.find(x => x.box_no === selBox);
      if (!bx) return;
      const ln = bx.lines.find(x => x.id === line.id);
      if (!ln) return;
      const bt = (ln.batches || []).find(x => x.batch_no === batchObj.batch_no);
      if (!bt) return;
      const maxForThis = getMaxCountableForLine(ln, selBox);
      let otherBatchesCtd = 0;
      (ln.batches || []).forEach(b => {
        if (b.batch_no !== batchObj.batch_no) {
          otherBatchesCtd += (b.counted_qty || 0);
        }
      });
      const maxForBatch = maxForThis !== Infinity ? Math.max(0, maxForThis - otherBatchesCtd) : Infinity;
      const parsedVal = Math.max(0, +val || 0);
      let ctd = parsedVal;
      if (maxForBatch !== Infinity && parsedVal > maxForBatch) {
        ctd = maxForBatch;
        toast(`Cannot exceed overdelivery tolerance (${ln.overdelivery_tolerance || 0}%). Max allowed is ${maxForBatch} ${ln.uom || 'EA'}`);
      }
      const packed = bt.packed_qty || 0;
      const dmg = Math.max(0, packed - ctd);
      bt.counted_qty = ctd;
      bt.damaged = dmg;
      if (Array.isArray(bt.bin_splits) && bt.bin_splits.length > 0) {
        bt.bin_splits[0].qty = ctd;
        for (let i = 1; i < bt.bin_splits.length; i++) {
          bt.bin_splits[i].qty = 0;
        }
      }
      bt.touched = true;
    });
  };

  const handleBatchDamagedChange = (line, batchObj, val) => {
    updateC(c => {
      const bx = c.boxes.find(x => x.box_no === selBox);
      if (!bx) return;
      const ln = bx.lines.find(x => x.id === line.id);
      if (!ln) return;
      const bt = (ln.batches || []).find(x => x.batch_no === batchObj.batch_no);
      if (!bt) return;
      const packed = bt.packed_qty || 0;
      const dmg = Math.min(packed, Math.max(0, +val || 0));
      const ctd = Math.max(0, packed - dmg);
      bt.damaged = dmg;
      bt.counted_qty = ctd;
      if (dmg > 0) {
        bt.damaged_warehouse = bt.damaged_warehouse || bt.warehouse || ln.warehouse;
      }
      if (Array.isArray(bt.bin_splits) && bt.bin_splits.length > 0) {
        let remaining = ctd;
        for (let i = 0; i < bt.bin_splits.length; i++) {
          const currentBinQty = bt.bin_splits[i].qty || 0;
          const allocated = Math.min(currentBinQty, remaining);
          bt.bin_splits[i].qty = allocated;
          remaining -= allocated;
        }
        if (remaining > 0) {
          bt.bin_splits[0].qty = (bt.bin_splits[0].qty || 0) + remaining;
        }
      }
      bt.touched = true;
    });
  };

  const handleBatchBinSplitQtyChange = (line, batchObj, splitIndex, val) => {
    updateC(c => {
      const bx = c.boxes.find(x => x.box_no === selBox);
      if (!bx) return;
      const ln = bx.lines.find(x => x.id === line.id);
      if (!ln) return;
      const bt = (ln.batches || []).find(x => x.batch_no === batchObj.batch_no);
      if (!bt || !Array.isArray(bt.bin_splits) || !bt.bin_splits[splitIndex]) return;
      const packed = bt.packed_qty || 0;
      let otherSum = 0;
      for (let i = 0; i < bt.bin_splits.length; i++) {
        if (i !== splitIndex) otherSum += (bt.bin_splits[i].qty || 0);
      }
      const maxForThis = Math.max(0, packed - otherSum);
      const parsedVal = Math.max(0, +val || 0);
      const finalVal = Math.min(maxForThis, parsedVal);
      bt.bin_splits[splitIndex].qty = finalVal;
      bt.counted_qty = otherSum + finalVal;
      bt.damaged = Math.max(0, packed - bt.counted_qty);
      if (bt.damaged > 0) {
        bt.damaged_warehouse = bt.damaged_warehouse || bt.warehouse || ln.warehouse;
      }
      bt.touched = true;
    });
  };

  const finishSeals = () => {
    const units = (C.packaging_units && C.packaging_units.length > 0) ? C.packaging_units : C.boxes;
    const left = units.filter(x => !x.seal_checked).length;
    if (left > 0) return toast(`Cannot proceed — ${left} seal${left === 1 ? " remains" : "s remain"} unchecked.`);

    const damagedUnits = units.filter(x => x.seal_status === 'damaged');
    if (damagedUnits.length > 0 && !C.approval_accepted && C.gate_entry_decision !== 'ALLOW') {
      if (!C.workflow_request_id || C.gate_entry_decision !== 'PENDING_APPROVAL') {
        setDialogContent({
          title: "Package Damage Detected — Approval Required",
          body: (
            <div>
              <div className="miv-warnbox" style={{ marginBottom: '12px' }}>
                <b>{damagedUnits.length} package unit(s) have been damaged.</b>
              </div>
              <p style={{ fontSize: '13px', color: '#4b5563', lineHeight: '1.5' }}>
                Before proceeding to the counting phase, this consignment must be submitted to the <b>Gate Entry Approval Workflow (Workflow ID: 17)</b>.
              </p>
              <div style={{ background: '#f8fafc', padding: '10px 12px', borderRadius: '6px', border: '1px solid #e2e8f0', fontSize: '12px', marginTop: '8px' }}>
                <b>Workflow Message:</b> "{damagedUnits.length} package unit(s) have been damaged"
              </div>
            </div>
          ),
          buttons: [
            { label: "Cancel", onClick: closeDialog },
            {
              label: "Submit to Gate Entry Approval",
              cls: "warn",
              onClick: () => {
                closeDialog();
                handleDamageApprovalSubmit(damagedUnits.length);
              }
            }
          ]
        });
        return;
      } else {
        handleCheckApprovalStatus();
        return;
      }
    }

    updateC(c => {
      c.seals_done_at = now();
      c.stage = "count";
      if (c.packaging_units && c.packaging_units.length > 0) {
        c.boxes.forEach(b => {
          const pu = c.packaging_units.find(u => u.unit_id === b.box_no || u.id === b.id);
          if (pu) {
            b.seal_checked = pu.seal_checked;
            b.seal_ok = pu.seal_ok;
            b.seal_status = pu.seal_status;
            b.seal_at = pu.seal_at;
          }
        });
      }
    });
    if (!selBox && C.boxes.length > 0) {
      setSelBox(C.boxes[0].box_no);
    }
    setEcho({ kind: "idle", text: "Count phase.", sub: "Key each quantity, by batch." });
  };

  const selectBox = (bno) => {
    const b = C.boxes.find(x => x.box_no === bno);
    if (!b) return;

    // Check if seal was checked on box or matching packaging unit
    let isChecked = b.seal_checked;
    if (!isChecked && C.packaging_units && C.packaging_units.length > 0) {
      const pu = C.packaging_units.find(u => u.unit_id === b.box_no || u.id === b.id || (u.unit_id && b.box_no && u.unit_id.replace(/\D/g, '') === b.box_no.replace(/\D/g, '')));
      if (pu && pu.seal_checked) {
        isChecked = true;
        b.seal_checked = true;
        b.seal_ok = pu.seal_ok;
        b.seal_status = pu.seal_status;
      }
    }
    // If the operator has passed the seal verification stage and is in count stage, all seals were verified
    if (!isChecked && C.stage === "count") {
      isChecked = true;
      b.seal_checked = true;
      if (b.seal_ok === null) b.seal_ok = true;
      if (!b.seal_status) b.seal_status = 'intact';
    }

    if (!isChecked && C.stage !== "seal") {
      return toast("Cannot open this box — its seal was not checked.");
    }
    setSelBox(b.box_no);
    setEcho({ kind: "idle", text: b.box_no, sub: b.counted ? "Already counted, but you can revise it." : "Ready to count." });
  };

  const getBoxMissingBins = (box) => {
    const missing = [];
    if (!box || !box.lines) return missing;
      box.lines.forEach((l, idx) => {
        const itemLabel = l.item_no || l.description || `Item #${idx + 1}`;
        const lConfKey = l.confirmation_control_key != null ? l.confirmation_control_key : C?.confirmation_control_key;
        if (isBatched(l)) {
          (l.batches || []).forEach(bt => {
            const counted = +bt.counted_qty || 0;
            const damaged = +bt.damaged || 0;
            const accepted = Math.max(0, counted - damaged);
            const btWh = bt.warehouse || l.warehouse;
            const btConfKey = bt.confirmation_control_key != null ? bt.confirmation_control_key : lConfKey;
            if (isWarehouseBinRequired(btWh, btConfKey)) {
              if (accepted > 0) {
                if (bt.bin_splits && bt.bin_splits.length > 1) {
                  bt.bin_splits.forEach((s, sIdx) => {
                    const sWh = s.warehouse || btWh;
                    if (isWarehouseBinRequired(sWh, btConfKey) && (+s.qty || 0) > 0 && (!s.bin || !s.bin.trim())) {
                      missing.push(`${itemLabel} Batch ${bt.batch_no} (Bin ${sIdx + 1})`);
                    }
                  });
                } else if (!bt.bin || !bt.bin.trim()) {
                  missing.push(`${itemLabel} Batch ${bt.batch_no}`);
                }
              }
            }
          });
        } else {
          const st = lineState(l);
          const accepted = st.accepted;
          const damaged = st.damaged;
          const lWh = l.warehouse;
          if (isWarehouseBinRequired(lWh, lConfKey)) {
            if (accepted > 0) {
              if (l.bin_splits && l.bin_splits.length > 1) {
                l.bin_splits.forEach((s, sIdx) => {
                  const sWh = s.warehouse || lWh;
                  if (isWarehouseBinRequired(sWh, lConfKey) && (+s.qty || 0) > 0 && (!s.bin || !s.bin.trim())) {
                    missing.push(`${itemLabel} (Bin ${sIdx + 1})`);
                  }
                });
              } else if (!l.bin || !l.bin.trim()) {
                missing.push(itemLabel);
              }
            }
          }
        }
      });
    return missing;
  };

  const getBoxMissingCountries = (box) => {
    const missing = [];
    if (!box || !box.lines) return missing;
    box.lines.forEach((l, idx) => {
      const itemLabel = l.item_no || l.description || `Item #${idx + 1}`;
      if (isBatched(l)) {
        (l.batches || []).forEach(bt => {
          if (isZFRM(l) || isZFRM(bt)) {
            const cty = (bt.country_of_origin || l.country_of_origin || '').trim();
            if (!cty) {
              missing.push(`${itemLabel} Batch ${bt.batch_no}`);
            }
          }
        });
      } else {
        if (isZFRM(l)) {
          const cty = (l.country_of_origin || '').trim();
          if (!cty) {
            missing.push(itemLabel);
          }
        }
      }
    });
    return missing;
  };

  const markBoxCounted = (bno) => {
    const box = C.boxes.find(x => x.box_no === bno);
    if (!box) return;

    const missingBins = getBoxMissingBins(box);
    if (missingBins.length > 0) {
      return toast(`Storage Bin is mandatory! Please select a bin for: ${missingBins.slice(0, 3).join(', ')}${missingBins.length > 3 ? '...' : ''}`);
    }

    const missingCountries = getBoxMissingCountries(box);
    if (missingCountries.length > 0) {
      return toast(`Country of Origin is mandatory for ZFRM material! Please select country for: ${missingCountries.slice(0, 3).join(', ')}${missingCountries.length > 3 ? '...' : ''}`);
    }

    updateC(c => {
      const b = c.boxes.find(x => x.box_no === bno);
      if (!b) return;
      b.counted = true;
      b.counted_at = b.counted_at || now();
      b.lines.forEach(l => {
        if (!l.touched && lineState(l).counted === 0) {
          if (isBatched(l)) { l.batches.forEach(bt => { bt.counted_qty = 0; bt.touched = true; }); }
          else { l.counted_qty = 0; l.touched = true; }
        }
      });
    });
    const next = C.boxes.find(x => !x.counted && x.box_no !== bno);
    if (next) selectBox(next.box_no);
    else setSelBox(null);
    setEcho({ kind: "ok", text: `${bno} counted.`, sub: "All lines marked." });
  };

  const reconcile = () => {
    const left = C.boxes.filter(x => !x.counted).length;
    if (left > 0) return toast(`Cannot reconcile — ${left} box${left === 1 ? " remains" : "es remain"} uncounted.`);

    const allMissingBins = [];
    const allMissingCountries = [];
    C.boxes.forEach(bx => {
      const bMiss = getBoxMissingBins(bx);
      if (bMiss.length > 0) {
        allMissingBins.push(`${bx.box_no}: ${bMiss.join(', ')}`);
      }
      const cMiss = getBoxMissingCountries(bx);
      if (cMiss.length > 0) {
        allMissingCountries.push(`${bx.box_no}: ${cMiss.join(', ')}`);
      }
    });

    if (allMissingBins.length > 0) {
      return toast(`Cannot reconcile — Storage Bin is mandatory! Missing bins in: ${allMissingBins[0]}`);
    }

    if (allMissingCountries.length > 0) {
      return toast(`Cannot reconcile — Country of Origin is mandatory for ZFRM! Missing in: ${allMissingCountries[0]}`);
    }

    const s = summary();

    updateC(c => {
      c.counted_at = c.counted_at || now();
      const reasons = [];
      if (s.sealBroken) reasons.push(`${s.sealBroken} box${s.sealBroken === 1 ? "" : "es"} arrived with a broken seal`);
      if (s.short) reasons.push(`${s.short} line${s.short === 1 ? "" : "s"} short-supplied against the packing slip`);
      if (s.excess) reasons.push(`${s.excess} line${s.excess === 1 ? "" : "s"} over-supplied against the packing slip`);
      if (s.damaged) reasons.push(`${s.damaged} unit${s.damaged === 1 ? "" : "s"} found damaged on arrival`);
      if (s.unlisted) reasons.push(`${s.unlisted} line${s.unlisted === 1 ? "" : "s"} found but not listed on the slip`);

      c.stage = "reconcile";
      if (reasons.length === 0) {
        c.auto_approved = { ref: "AUTO-" + c.gate_entry_no.replace(/^GE-/, "") };
        c.decision = { action: "accept", by: "System", reason: "Auto-approved: exact match and seals intact", automatic: true };
        toast("Perfect match — auto-approved.");
      } else if (!c.hold) {
        const hid = "HLD-" + c.gate_entry_no.replace(/^GE-/, "");
        c.hold = { id: hid, raised_at: now(), reasons };
        c.approval = { id: "APP-" + hid.replace(/^HLD-/, ""), requested_at: now() };
        c.vendor_share = {
          portal_ref: "/share/c-" + hid, shared_at: now(), rows: allLines().map(({ box, line }) => {
            const st = lineState(line);
            if (isBatched(line)) {
              return line.batches.map(bt => ({
                box_no: box.box_no, item_no: line.item_no, description: line.description,
                batch_no: bt.batch_no, packed_qty: +bt.packed_qty || 0, counted_qty: +bt.counted_qty || 0,
                variance: (+bt.counted_qty || 0) - (+bt.packed_qty || 0), note: bt.remark || (bt.unlisted ? "Not on slip" : "")
              }));
            } else {
              return [{
                box_no: box.box_no, item_no: line.item_no, description: line.description, batch_no: "",
                packed_qty: st.packed, counted_qty: st.counted, variance: st.vsSlip,
                note: line.remark || (line.unlisted ? "Not on slip" : "")
              }];
            }
          }).flat()
        };
        toast("Hold raised. Discrepancies shared with vendor.");
      }
    });
  };

  const askDecision = (action) => {
    const accept = action === "accept";
    let who = "", why = "", rn = "";
    setDialogContent({
      title: accept ? "Accept the material" : "Reject and return",
      body: <div>
        <div className={accept ? "miv-warnbox" : "miv-danger"}>
          {accept ? "Inward will be raised for the quantities counted, less anything damaged — not for the quantities on the slip."
            : "Nothing enters the warehouse. The consignment goes back to the vendor."}
        </div>
        <div className="miv-fld" style={{ marginTop: "14px" }}>
          <label>Approved by</label>
          <input placeholder="name or employee code" onChange={e => who = e.target.value} />
        </div>
        <div className="miv-fld">
          <label>Reason</label>
          <select onChange={e => why = e.target.value}>
            {(accept ? ["Shortage accepted, debit note raised", "Excess accepted, PO to be amended", "Damage within tolerance", "Documentation corrected with vendor", "Urgent — production need"]
              : ["Short supply beyond tolerance", "Material does not match the order", "Damaged in transit", "Seal broken, contents not trustworthy", "No test certificate", "Wrong specification"])
              .map(r => <option key={r}>{r}</option>)}
          </select>
        </div>
        <div className="miv-fld">
          <label>Note (optional)</label>
          <input onChange={e => rn = e.target.value} />
        </div>
      </div>,
      buttons: [
        { label: "Cancel", onClick: closeDialog },
        {
          label: accept ? "Accept" : "Reject", cls: accept ? "go" : "warn", onClick: () => {
            if (!who.trim()) { toast("A name is needed against this decision."); return; }
            const finalWhy = why + (rn.trim() ? ` — ${rn.trim()}` : "");
            updateC(c => {
              c.decision = { action, by: who.trim(), reason: finalWhy, at: now() };
              if (c.hold) { c.hold.released_at = now(); c.hold.released_by = who.trim(); }
            });
            closeDialog();
          }
        }
      ]
    });
  };

  // --- Rendering Helpers ---
  const currentStageIndex = STAGES.findIndex(s => s.id === C.stage);
  const s = summary();

  return (
    <div className="miv-pane p-4" style={{ backgroundColor: 'transparent' }}>
      <PageHeader onBack={onBack} title="Material inward verification" />

      <div className="miv-pagebar">
        <div className="miv-stamp">Gate Entry</div><div className="miv-pb"><b>{C.gate_entry_no}</b></div>
        {/* <div className="miv-stamp" style={{ marginLeft: "8px" }}>Vehicle</div><div className="miv-pb">{C.vehicle_no} · {C.vehicle_type}</div> */}

        <div className="miv-stamp" style={{ marginLeft: "8px" }}>Vehicle</div><div className="miv-pb">{C.vehicle_no} </div>
        <div className="miv-espacer"></div>
        <div className="miv-pb" onClick={() => window.print()}>Print</div>
        <div className="miv-pb warn" onClick={clearConsignment}>Clear</div>
      </div>

      <div className="miv-rail">
        {STAGES.map((st, i) => {
          let cls = "miv-st";
          if (i < currentStageIndex) cls += " done";
          else if (i === currentStageIndex) cls += " now";
          else if (st.id === "outcome" && C.hold && !C.hold.released_at && !C.decision) cls += " blocked";
          return (
            <div key={st.id} className={cls}>
              <div className="n">
                {i < currentStageIndex ? <span className="miv-tick">✓</span> : <span>0{i + 1}</span>}
                {st.title}
              </div>
              <div className="t">{st.sub}</div>
              <div className="s">{st.id === "outcome" && C.hold && !C.decision ? "Awaiting approval" : ""}</div>
            </div>
          );
        })}
      </div>

      <div className="miv-card">
        <header>
          <h2>{C.vendor_name}</h2>
          <span className="miv-chip grey">{C.vendor_no}</span>
        </header>
        <div className="miv-hdr">
          <div><label>Packing Slip</label><b>{C.packing_slip_no}</b> <span style={{ color: "var(--muted)", fontSize: "12px" }}>· {C.packing_slip_date}</span></div>
          <div><label>Purchase Order</label><b>{C.po_no}</b> <span style={{ color: "var(--muted)", fontSize: "12px" }}>· {C.order_date}</span></div>
          <div><label>Vendor Invoice</label><b>{C.vendor_inv_no}</b></div>
          {/* <div><label>Plant</label><b>{C.plant || C.plant_code || "—"}</b></div> */}
          <div><label>Arrived At</label><b>{C.gate_in}</b></div>
          {/* <div><label>Destination</label><b>{C.location}</b></div> */}
        </div>
      </div>

      {C.stage === "seal" && (() => {
        const units = (C.packaging_units && C.packaging_units.length > 0) ? C.packaging_units : C.boxes.map(b => ({
          unit_id: b.box_no,
          pack_type: 'box',
          parent_pack_id: '',
          level: 3,
          seal_no: b.seal_no,
          net_kg: b.net_kg,
          gross_kg: b.gross_kg,
          length: b.length,
          breadth: b.breadth,
          height: b.height,
          seal_checked: b.seal_checked,
          seal_ok: b.seal_ok,
          seal_status: b.seal_status,
          seal_at: b.seal_at
        }));
        const hasHierarchy = units.some(u => u.pack_type === 'pallet' || u.pack_type === 'carton');
        const damagedCount = units.filter(x => x.seal_status === 'damaged').length;
        const totalChecked = units.filter(x => x.seal_checked).length;

        // Build hierarchical tree: link child cartons to parent pallets, child boxes to parent cartons
        const unitMap = new Map();
        units.forEach(u => unitMap.set(u.unit_id, { ...u, children: [] }));
        const rootNodes = [];
        units.forEach(u => {
          const node = unitMap.get(u.unit_id);
          if (u.parent_pack_id && unitMap.has(u.parent_pack_id)) {
            unitMap.get(u.parent_pack_id).children.push(node);
          } else {
            rootNodes.push(node);
          }
        });

        const isUnitExpanded = (unitId, sealChecked) => {
          if (expandedUnits[unitId] !== undefined) {
            return !!expandedUnits[unitId];
          }
          return !!sealChecked;
        };

        const flattenVisibleTree = (nodes, result = []) => {
          nodes.forEach((node, index) => {
            const isLast = index === nodes.length - 1;
            const hasChildren = node.children && node.children.length > 0;
            const isExpanded = isUnitExpanded(node.unit_id, node.seal_checked);

            let childType = 'units';
            if (hasChildren) {
              const firstChildType = (node.children[0].pack_type || '').toLowerCase();
              if (firstChildType === 'carton') childType = node.children.length === 1 ? 'carton' : 'cartons';
              else if (firstChildType === 'box') childType = node.children.length === 1 ? 'box' : 'boxes';
              else childType = `${firstChildType}s`;
            }

            result.push({
              ...node,
              isLast,
              hasChildren,
              isExpanded,
              childType
            });

            if (hasChildren && isExpanded) {
              flattenVisibleTree(node.children, result);
            }
          });
          return result;
        };

        const visibleRows = hasHierarchy ? flattenVisibleTree(rootNodes) : units.map(u => ({ ...u, hasChildren: false, isExpanded: false }));

        const handleVerifySeal = (unitId, sealOk, sealStatus) => {
          updateC(c => {
            if (c.packaging_units && c.packaging_units.length > 0) {
              const pu = c.packaging_units.find(x => x.unit_id === unitId || x.id === unitId);
              if (pu) {
                if (sealStatus === null) {
                  pu.seal_checked = false;
                  pu.seal_ok = null;
                  pu.seal_status = null;
                  pu.seal_at = null;
                } else {
                  pu.seal_checked = true;
                  pu.seal_ok = sealOk;
                  pu.seal_status = sealStatus;
                  pu.seal_at = now();
                }
              }
            }
            const bx = c.boxes.find(x => x.box_no === unitId || x.id === unitId);
            if (bx) {
              if (sealStatus === null) {
                bx.seal_checked = false;
                bx.seal_ok = null;
                bx.seal_status = null;
                bx.seal_at = null;
              } else {
                bx.seal_checked = true;
                bx.seal_ok = sealOk;
                bx.seal_status = sealStatus;
                bx.seal_at = now();
              }
            }
          });

          // Automatically expand this unit once verified so operator sees the child units inside it!
          if (sealStatus !== null) {
            setExpandedUnits(prev => ({
              ...prev,
              [unitId]: true
            }));
          }
        };

        return (
          <div className="miv-card">
            <header>
              <h2>{hasHierarchy ? "Step 1 — Verify seals on all handling units (Pallet, Carton, Box)" : "Step 1 — Verify seals on every box"}</h2>
              <div className="miv-acts">
                <button className="miv-mini" onClick={() => {
                  const todo = units.filter(x => !x.seal_checked);
                  if (!todo.length) return toast("Every seal is already checked.");
                  setDialogContent({
                    title: "Mark every seal intact?",
                    body: <div className="miv-warnbox">{todo.length} unit(s) would be recorded as arriving with the seal intact.</div>,
                    buttons: [
                      { label: "Cancel", onClick: closeDialog },
                      {
                        label: "I checked them all", cls: "go", onClick: () => {
                          updateC(c => {
                            if (c.packaging_units && c.packaging_units.length > 0) {
                              c.packaging_units.forEach(x => {
                                x.seal_checked = true;
                                x.seal_ok = true;
                                x.seal_status = 'intact';
                                x.seal_at = now();
                              });
                            }
                            c.boxes.forEach(x => {
                              x.seal_checked = true;
                              x.seal_ok = true;
                              x.seal_status = 'intact';
                              x.seal_at = now();
                            });
                          });
                          const allExpanded = {};
                          units.forEach(u => { allExpanded[u.unit_id] = true; });
                          setExpandedUnits(allExpanded);
                          closeDialog();
                        }
                      }
                    ]
                  });
                }}>Mark all intact</button>
              </div>
            </header>

            {damagedCount > 0 && !C.approval_accepted && (
              <div style={{
                margin: '12px 16px 0 16px',
                padding: '12px 16px',
                borderRadius: '8px',
                background: C.gate_entry_decision === 'PENDING_APPROVAL' ? '#fffbeb' : '#fef2f2',
                border: `1px solid ${C.gate_entry_decision === 'PENDING_APPROVAL' ? '#fde68a' : '#fecaca'}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
                flexWrap: 'wrap'
              }}>
                <div>
                  <div style={{ fontWeight: 600, color: C.gate_entry_decision === 'PENDING_APPROVAL' ? '#92400e' : '#991b1b', fontSize: '13px' }}>
                    {C.gate_entry_decision === 'PENDING_APPROVAL' ? '⏳ Approval Pending: ' : '⚠️ Damage Reported: '}
                    {damagedCount} handling unit(s) have been damaged
                  </div>
                  <div style={{ fontSize: '12px', color: C.gate_entry_decision === 'PENDING_APPROVAL' ? '#b45309' : '#b91c1c', marginTop: '2px' }}>
                    {C.gate_entry_decision === 'PENDING_APPROVAL'
                      ? `Workflow Request #${C.workflow_request_id || ''} is awaiting approval in Gate Entry Approval Workflow (ID: 17). Cannot proceed to Count until approved.`
                      : 'Consignment requires Gate Entry Approval Workflow before moving to the next step.'}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  {C.gate_entry_decision === 'PENDING_APPROVAL' ? (
                    <button
                      type="button"
                      className="miv-pb go"
                      style={{ padding: '6px 14px', fontSize: '12px', whiteSpace: 'nowrap' }}
                      onClick={handleCheckApprovalStatus}
                    >
                      Check Approval Status
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="miv-pb warn"
                      style={{ padding: '6px 14px', fontSize: '12px', whiteSpace: 'nowrap' }}
                      onClick={() => handleDamageApprovalSubmit(damagedCount)}
                    >
                      Submit Gate Entry Approval (Workflow ID: 17)
                    </button>
                  )}
                </div>
              </div>
            )}

            {C.approval_accepted && damagedCount > 0 && (
              <div style={{
                margin: '12px 16px 0 16px',
                padding: '10px 16px',
                borderRadius: '8px',
                background: '#f0fdf4',
                border: '1px solid #bbf7d0',
                display: 'flex',
                alignItems: 'center',
                gap: '8px'
              }}>
                <span style={{ color: '#16a34a', fontWeight: 600, fontSize: '13px' }}>✓ Gate Entry Damage Approved by Workflow.</span>
                <span style={{ fontSize: '12px', color: '#15803d' }}>You may now proceed to count materials.</span>
              </div>
            )}

            {C.has_discrepancy && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '10px 16px', background: '#f8fafc', borderBottom: '1px solid #e2e8f0', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <label style={{ fontSize: '12px', fontWeight: 600, color: '#334155' }}>Total Box Count:</label>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    style={{ width: '65px', padding: '4px 8px', fontSize: '12px', border: '1px solid #cbd5e1', borderRadius: '4px', background: '#fff' }}
                    value={boxCountInput}
                    onChange={(e) => setBoxCountInput(e.target.value)}
                  />
                  <button
                    type="button"
                    className="miv-mini"
                    style={{ background: '#0284c7', color: '#fff', border: 'none', padding: '4px 10px', borderRadius: '4px', cursor: 'pointer' }}
                    onClick={() => handleSetBoxCount(boxCountInput)}
                  >
                    Apply Count
                  </button>
                </div>
                <div style={{ borderLeft: '1px solid #cbd5e1', height: '20px' }}></div>
                <button
                  type="button"
                  className="miv-mini"
                  style={{ background: '#ffffff', border: '1px solid #cbd5e1', padding: '4px 10px', borderRadius: '4px', cursor: 'pointer' }}
                  onClick={handleAddBox}
                >
                  + Add Another Box
                </button>
              </div>
            )}

            <div className="miv-card-body">
              <table className="miv-g">
                <thead>
                  <tr>
                    <th>PACKAGE UNIT</th>
                    {hasHierarchy && <th>TYPE</th>}
                    {hasHierarchy && <th>PARENT UNIT</th>}
                    <th>MANIFEST SEAL</th>
                    <th>NET WEIGHT</th>
                    <th>GROSS WEIGHT</th>
                    <th>DIMENSIONS</th>
                    <th>STATUS</th>
                    <th>VERIFICATION</th>
                    {hasHierarchy && <th>ACTIONS</th>}
                    {C.has_discrepancy && <th></th>}
                  </tr>
                </thead>
                <tbody>
                  {visibleRows.map((u, ui) => {
                    const unitKey = u.unit_id || u.id || `unit-${ui}`;
                    const pType = (u.pack_type || 'box').toLowerCase();
                    const typeBadge = pType === 'pallet'
                      ? <span className="miv-chip" style={{ background: '#e0f2fe', color: '#0369a1', border: '1px solid #bae6fd', fontWeight: 600, fontSize: '11px', letterSpacing: '0.03em' }}>PALLET</span>
                      : pType === 'carton'
                        ? <span className="miv-chip" style={{ background: '#fef3c7', color: '#b45309', border: '1px solid #fde68a', fontWeight: 600, fontSize: '11px', letterSpacing: '0.03em' }}>CARTON</span>
                        : <span className="miv-chip" style={{ background: '#f3e8ff', color: '#7e22ce', border: '1px solid #e9d5ff', fontWeight: 600, fontSize: '11px', letterSpacing: '0.03em' }}>BOX</span>;

                    return (
                      <tr key={unitKey} style={{ background: u.level === 1 ? '#ffffff' : (u.level === 2 ? '#fafafa' : '#fcfcfc') }}>
                        <td className="mono" style={{ verticalAlign: 'middle', whiteSpace: 'nowrap', padding: '9px 12px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            {/* Tree guide indicator for Level 2 (Carton) */}
                            {hasHierarchy && u.level === 2 && (
                              <div style={{ display: 'inline-flex', alignItems: 'center', marginLeft: '14px', marginRight: '2px' }}>
                                <svg width="20" height="24" viewBox="0 0 20 24" fill="none" style={{ overflow: 'visible' }}>
                                  <path
                                    d={u.isLast ? "M 8 0 V 12 H 18" : "M 8 0 V 24 M 8 12 H 18"}
                                    stroke="#93c5fd"
                                    strokeWidth="2"
                                    strokeLinecap="round"
                                  />
                                </svg>
                              </div>
                            )}
                            {/* Tree guide indicator for Level 3 (Box) */}
                            {hasHierarchy && u.level === 3 && (
                              <div style={{ display: 'inline-flex', alignItems: 'center', marginLeft: '36px', marginRight: '2px' }}>
                                <svg width="20" height="24" viewBox="0 0 20 24" fill="none" style={{ overflow: 'visible' }}>
                                  <path
                                    d={u.isLast ? "M 8 0 V 12 H 18" : "M 8 0 V 24 M 8 12 H 18"}
                                    stroke="#94a3b8"
                                    strokeWidth="1.8"
                                    strokeDasharray="3 3"
                                    strokeLinecap="round"
                                  />
                                </svg>
                              </div>
                            )}

                            {/* Chevron if unit has children */}
                            {hasHierarchy && u.hasChildren ? (
                              <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); toggleExpand(u.unit_id, u.seal_checked); }}
                                style={{
                                  background: 'transparent',
                                  border: 'none',
                                  cursor: 'pointer',
                                  padding: '2px 4px',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  color: u.isExpanded ? '#0284c7' : '#64748b',
                                  borderRadius: '4px'
                                }}
                                title={u.isExpanded ? "Collapse" : "Expand"}
                              >
                                <svg
                                  width="16"
                                  height="16"
                                  viewBox="0 0 24 24"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="2.5"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  style={{
                                    transform: u.isExpanded ? 'rotate(90deg)' : 'rotate(0deg)',
                                    transition: 'transform 0.18s ease'
                                  }}
                                >
                                  <polyline points="9 18 15 12 9 6"></polyline>
                                </svg>
                              </button>
                            ) : (
                              hasHierarchy && <span style={{ width: u.level > 1 ? '10px' : '22px' }} />
                            )}

                            {/* SVG Isometric Unit Icon */}
                            {pType === 'pallet' && (
                              <svg width="24" height="24" viewBox="0 0 32 32" fill="none" style={{ flexShrink: 0 }}>
                                <rect x="3" y="19" width="26" height="3" rx="0.5" fill="#b45309" />
                                <rect x="3" y="25" width="26" height="3" rx="0.5" fill="#78350f" />
                                <rect x="5" y="22" width="4" height="3" fill="#92400e" />
                                <rect x="14" y="22" width="4" height="3" fill="#92400e" />
                                <rect x="23" y="22" width="4" height="3" fill="#92400e" />
                                <path d="M8 12l8-4 8 4-8 4-8-4z" fill="#fde68a" />
                                <path d="M8 12v6l8 3v-6l-8-3z" fill="#f59e0b" />
                                <path d="M24 12v6l-8 3v-6l8-3z" fill="#d97706" />
                              </svg>
                            )}
                            {pType === 'carton' && (
                              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0 }}>
                                <path d="M12 2L3 6.5 12 11l9-4.5L12 2z" fill="#fde68a" />
                                <path d="M3 6.5V16l9 4.5V11L3 6.5z" fill="#f59e0b" />
                                <path d="M21 6.5V16l-9 4.5V11l9-4.5z" fill="#d97706" />
                                <path d="M12 11l4.5-2.25v4.5L12 15.5v-4.5z" fill="#b45309" opacity="0.35" />
                              </svg>
                            )}
                            {pType === 'box' && (
                              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0 }}>
                                <path d="M12 3L4 7.5 12 12l8-4.5L12 3z" fill="#fed7aa" />
                                <path d="M4 7.5V16.5l8 4.5V12L4 7.5z" fill="#fb923c" />
                                <path d="M20 7.5V16.5l-8 4.5V12l8-4.5z" fill="#ea580c" />
                              </svg>
                            )}

                            {/* Unit ID */}
                            <span style={{ fontWeight: 700, fontSize: u.level === 1 ? '14px' : '13px', color: '#0f172a' }}>
                              {u.unit_id}
                            </span>
                            {!hasHierarchy && typeBadge}
                          </div>
                        </td>
                        {hasHierarchy && <td>{typeBadge}</td>}
                        {hasHierarchy && (
                          <td style={{ fontSize: '12px', color: u.parent_pack_id ? 'var(--foreground)' : 'var(--muted)' }}>
                            {u.parent_pack_id ? <span className="miv-chip grey" style={{ fontSize: '11px' }}>{u.parent_pack_id}</span> : '—'}
                          </td>
                        )}
                        <td>
                          {C.has_discrepancy ? (
                            <input
                              type="text"
                              className="miv-cnt"
                              placeholder="Seal No..."
                              style={{ width: '110px', fontSize: '11px', textAlign: 'left', padding: '3px 6px' }}
                              value={u.seal_no || ''}
                              onChange={(e) => updateC(c => {
                                const targetId = u.unit_id;
                                if (c.packaging_units) {
                                  const pu = c.packaging_units.find(x => x.unit_id === targetId || x.id === targetId);
                                  if (pu) pu.seal_no = e.target.value;
                                }
                                const bx = c.boxes.find(x => x.box_no === targetId);
                                if (bx) bx.seal_no = e.target.value;
                              })}
                            />
                          ) : (
                            <span className="mono">{u.seal_no || '—'}</span>
                          )}
                        </td>
                        <td>
                          {C.has_discrepancy && pType === 'box' ? (
                            <input
                              type="number"
                              className="miv-cnt"
                              placeholder="0"
                              style={{ width: '70px', fontSize: '11px', padding: '3px 6px' }}
                              value={u.net_kg || ''}
                              onChange={(e) => updateC(c => {
                                const val = parseFloat(e.target.value) || 0;
                                const targetId = u.unit_id;
                                if (c.packaging_units) {
                                  const pu = c.packaging_units.find(x => x.unit_id === targetId || x.id === targetId);
                                  if (pu) pu.net_kg = val;
                                }
                                const bx = c.boxes.find(x => x.box_no === targetId);
                                if (bx) bx.net_kg = val;
                              })}
                            />
                          ) : (
                            <span>{u.net_kg ? `${nf(u.net_kg)} kg` : "—"}</span>
                          )}
                        </td>
                        <td>
                          {C.has_discrepancy && pType === 'box' ? (
                            <input
                              type="number"
                              className="miv-cnt"
                              placeholder="0"
                              style={{ width: '70px', fontSize: '11px', padding: '3px 6px' }}
                              value={u.gross_kg || ''}
                              onChange={(e) => updateC(c => {
                                const val = parseFloat(e.target.value) || 0;
                                const targetId = u.unit_id;
                                if (c.packaging_units) {
                                  const pu = c.packaging_units.find(x => x.unit_id === targetId || x.id === targetId);
                                  if (pu) pu.gross_kg = val;
                                }
                                const bx = c.boxes.find(x => x.box_no === targetId);
                                if (bx) bx.gross_kg = val;
                              })}
                            />
                          ) : (
                            <span>{u.gross_kg ? `${nf(u.gross_kg)} kg` : "—"}</span>
                          )}
                        </td>
                        <td>{(u.length || u.breadth || u.height) ? `${u.length || 0}x${u.breadth || 0}x${u.height || 0} cm` : "—"}</td>
                        <td>
                          {!u.seal_checked ? <span className="miv-chip grey">UNCHECKED</span> :
                            u.seal_status === 'damaged' ? <span className="miv-chip" style={{ background: '#fef3c7', color: '#b45309', border: '1px solid #fde68a', fontWeight: 600 }}>DAMAGED</span> :
                            u.seal_ok ? <span className="miv-chip green">INTACT</span> :
                              <span className="miv-chip red">BROKEN</span>}
                        </td>
                        <td>
                          {!u.seal_checked ? (
                            <div style={{ display: "flex", gap: "6px" }}>
                              <button
                                className="miv-pb go"
                                style={{ padding: "5px 10px", fontSize: "11px" }}
                                onClick={() => handleVerifySeal(u.unit_id, true, 'intact')}
                              >
                                Seal intact
                              </button>
                              <button
                                className="miv-pb"
                                style={{ padding: "5px 10px", fontSize: "11px", background: '#f59e0b', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 500 }}
                                onClick={() => handleVerifySeal(u.unit_id, false, 'damaged')}
                              >
                                Damaged
                              </button>
                              <button
                                className="miv-pb warn"
                                style={{ padding: "5px 10px", fontSize: "11px" }}
                                onClick={() => handleVerifySeal(u.unit_id, false, 'broken')}
                              >
                                Broken
                              </button>
                            </div>
                          ) : (
                            <button
                              className="miv-mini"
                              onClick={() => handleVerifySeal(u.unit_id, null, null)}
                            >
                              Undo
                            </button>
                          )}
                        </td>
                        {hasHierarchy && (
                          <td style={{ whiteSpace: 'nowrap' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              {u.hasChildren && (
                                <button
                                  type="button"
                                  onClick={() => toggleExpand(u.unit_id, u.seal_checked)}
                                  style={{
                                    background: u.isExpanded ? '#f1f5f9' : '#f8fafc',
                                    border: '1px solid',
                                    borderColor: u.isExpanded ? '#e2e8f0' : '#cbd5e1',
                                    borderRadius: '14px',
                                    padding: '3px 10px',
                                    fontSize: '11px',
                                    color: u.isExpanded ? '#64748b' : '#334155',
                                    fontWeight: u.isExpanded ? 500 : 600,
                                    cursor: 'pointer',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '5px'
                                  }}
                                  title={u.isExpanded ? `Click to collapse ${u.childType}` : `Click to show ${u.children.length} ${u.childType}`}
                                >
                                  <span>{u.children.length} {u.childType}</span>
                                  <span style={{ fontSize: '9px', transform: u.isExpanded ? 'rotate(180deg)' : 'none', transition: 'transform 0.18s' }}>▼</span>
                                </button>
                              )}
                              <span style={{ color: '#94a3b8', fontSize: '15px', cursor: 'default' }}>⋮</span>
                            </div>
                          </td>
                        )}
                        {C.has_discrepancy && (
                          <td>
                            {pType === 'box' && C.boxes.length > 1 && (
                              <button
                                type="button"
                                className="miv-mini"
                                style={{ color: '#ef4444', border: 'none', background: 'transparent', cursor: 'pointer' }}
                                title="Remove Box"
                                onClick={() => handleRemoveBox(u.unit_id)}
                              >
                                <i className="fas fa-trash-alt"></i>
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <div className="miv-foot">
                <button className="miv-pb go big" onClick={finishSeals}>Continue to count</button>
                <span className="miv-stamp">{totalChecked} of {units.length} seals verified</span>
              </div>
            </div>
          </div>
        );
      })()}

      {C.stage === "count" && (() => {
        return (
          <div style={{ display: "flex", gap: "14px", alignItems: "flex-start" }}>
            <div style={{ width: "220px", minWidth: "200px", flexShrink: 0, display: "flex", flexDirection: "column", gap: "8px" }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
                <div style={{ fontFamily: "var(--mono)", fontSize: "9px", letterSpacing: ".12em", textTransform: "uppercase", color: "var(--muted)" }}>Consignment Units</div>
                <button
                  type="button"
                  className="qr-scan-btn"
                  style={{ padding: '2px 7px', fontSize: '11px', borderRadius: '4px' }}
                  onClick={() => setIsQrModalOpen(true)}
                  title="Scan Package / Unit QR Code"
                >
                  <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="3" width="7" height="7"></rect>
                    <rect x="14" y="3" width="7" height="7"></rect>
                    <rect x="14" y="14" width="7" height="7"></rect>
                    <rect x="3" y="14" width="7" height="7"></rect>
                  </svg>
                  Scan QR
                </button>
              </div>
              {C.boxes.map(b => (
                <div key={b.box_no} className={`miv-boxrow ${b.box_no === selBox ? "sel" : ""} ${b.counted ? "done" : "todo"}`} style={{ marginBottom: '6px' }}>
                  <div className="miv-boxhead" style={{ padding: '8px 10px', gap: '8px' }} onClick={() => selectBox(b.box_no)}>
                    <div className="miv-bno" style={{ fontSize: '13px', minWidth: '65px' }}>
                      {b.box_no}
                      {b.parent_pack_id && <span style={{ fontSize: '10px', color: 'var(--muted)', display: 'block', fontWeight: 'normal' }}>Parent: {b.parent_pack_id}</span>}
                    </div>
                    <div className="miv-bmeta" style={{ fontSize: '10px', minWidth: 0 }}>
                      {b.seal_status === 'damaged' ? <span style={{ color: "#d97706", fontWeight: 600 }}>Damaged {b.pack_type || 'unit'}</span> : b.seal_ok === false ? <span style={{ color: "var(--iron)" }}>Broken seal</span> : "Seal intact"}<br />
                      {b.lines.length} material{b.lines.length === 1 ? "" : "s"} · {b.counted ? "Counted" : "Uncounted"}
                    </div>
                  </div>
                </div>
              ))}
              <button className="miv-pb" style={{ marginTop: "6px", padding: "8px 12px", fontSize: "12px" }} onClick={() => goto("seal")}>Back to seals</button>
              <button
                className="miv-pb go"
                style={{
                  padding: "9px 12px",
                  fontSize: "12.5px",
                  ...((!C.boxes || C.boxes.length === 0 || C.boxes.some(x => !x.counted)) ? {
                    opacity: 0.45,
                    cursor: "not-allowed",
                    backgroundColor: "#94a3b8",
                    borderColor: "#94a3b8",
                    color: "#ffffff"
                  } : {})
                }}
                onClick={reconcile}
                disabled={!C.boxes || C.boxes.length === 0 || C.boxes.some(x => !x.counted)}
                title={(!C.boxes || C.boxes.length === 0 || C.boxes.some(x => !x.counted)) ? "Mark all units as counted before reconciling" : ""}
              >
                Finish counting &amp; Reconcile
              </button>
            </div>

            <div style={{ flex: 1, minWidth: 0 }}>
              {selBox ? (() => {
                const b = C.boxes.find(x => x.box_no === selBox);
                const packTypeLabel = b?.pack_type ? (b.pack_type.charAt(0).toUpperCase() + b.pack_type.slice(1)) : 'Unit';
                return (
                  <div className="miv-card">
                    <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 14px' }}>
                      <div>
                        <h2>{b.box_no}</h2>
                        <span className="miv-stamp">seal {b.seal_no} {b.seal_status === 'damaged' ? "· DAMAGED" : b.seal_ok === false ? "· BROKEN" : "· intact"}</span>
                      </div>
                      <button
                        type="button"
                        className="qr-scan-btn"
                        style={{ padding: '4px 10px', fontSize: '12px', borderRadius: '4px' }}
                        onClick={() => setIsQrModalOpen(true)}
                        title={`Scan ${packTypeLabel} QR Code`}
                      >
                        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                          <rect x="3" y="3" width="7" height="7"></rect>
                          <rect x="14" y="14" width="7" height="7"></rect>
                          <rect x="14" y="14" width="7" height="7"></rect>
                          <rect x="3" y="14" width="7" height="7"></rect>
                        </svg>
                        Scan {packTypeLabel} QR
                      </button>
                    </header>
                    <div className="miv-card-body" style={{ padding: '12px 14px 140px 14px', minHeight: '380px' }}>
                      <div style={{ display: "flex", gap: "10px", marginBottom: "12px", alignItems: "center" }}>
                        <select id="new-material-select" style={{ padding: "6px", borderRadius: "4px", border: "1px solid #ccc", flex: 1, fontSize: '13px' }}>
                          <option value="">-- Select Material from ASN --</option>
                          {(C.asnItems || []).map(item => {
                            const alreadyInBox = b.lines.some(l => (l.asn_item_id && item.id && l.asn_item_id === item.id) || (l.item_no === (item.itemNo || item.item_no) && ((!l.batch_no && !item.batchNo && !item.batch) || (l.batch_no && (l.batch_no === item.batchNo || l.batch_no === item.batch)))));
                            return (
                              <option key={item.id || item.itemNo} value={item.id || item.itemNo} disabled={alreadyInBox}>
                                {item.itemNo} - {item.description} {item.plant || item.plantCode ? `(Plant ${item.plant || item.plantCode})` : ''} {alreadyInBox ? '(Added)' : ''}
                              </option>
                            );
                          })}
                        </select>
                        <button type="button" className="miv-pb go" style={{ padding: '6px 12px' }} onClick={() => {
                          const sel = document.getElementById('new-material-select');
                          if (!sel.value) return;
                          const selectedId = sel.value;
                          const asnItem = C.asnItems.find(x => (x.id || x.itemNo) === selectedId);
                          if (!asnItem) return;
                          updateC(c => {
                            const bx = c.boxes.find(x => x.box_no === selBox);
                            // Prevent duplicate additions if clicked quickly or somehow bypassed
                            const alreadyInBox = bx.lines.some(l => (l.asn_item_id && asnItem.id && l.asn_item_id === asnItem.id) || (l.item_no === (asnItem.itemNo || asnItem.item_no) && ((!l.batch_no && !asnItem.batchNo && !asnItem.batch) || (l.batch_no && (l.batch_no === asnItem.batchNo || l.batch_no === asnItem.batch)))));
                            if (alreadyInBox) return;

                            const newId = `${bx.box_no}-${bx.lines.length}`;

                            // Check if this box had an original declared package quantity in ASN packages
                            const origBox = (c.original_boxes || []).find(x => x.box_no === selBox);
                            const origLine = origBox?.lines?.find(l => (l.item_no || l.itemNo) === (asnItem.itemNo || asnItem.item_no));

                            const totalShipped = asnItem.manifestQty || asnItem.packed_qty || asnItem.poQty || 0;
                            const alreadyPackedInOtherBoxes = sum(c.boxes.filter(x => x.box_no !== selBox), bRow =>
                              sum(bRow.lines.filter(l => (l.item_no || l.itemNo) === (asnItem.itemNo || asnItem.item_no)), l => l.packed_qty || 0)
                            );
                            const remainingQty = Math.max(0, totalShipped - alreadyPackedInOtherBoxes);

                            let packedQtyToUse = (origLine && origLine.packed_qty > 0)
                              ? origLine.packed_qty
                              : (remainingQty > 0 ? remainingQty : totalShipped);

                            const poQty = asnItem.poQty || totalShipped;
                            const itemBin = (origLine && origLine.bin) ? origLine.bin : ((asnItem.bin && asnItem.bin !== 'TL01') ? asnItem.bin : "");
                            const itemPlant = asnItem.plant || asnItem.plant_code || c.plant || c.plant_code || "";
                            const itemConfKey = asnItem.confirmation_control_key != null ? asnItem.confirmation_control_key : c.confirmation_control_key;
                            const itemWh = resolveDefaultWarehouse(itemPlant, itemConfKey);

                            let itemBatches = null;
                            const defaultCountryRaw = asnItem.countryOfOrigin || asnItem.country_of_origin || asnItem.originCountry || "IN";
                            const defaultCountry = getCountryCode(defaultCountryRaw) || defaultCountryRaw || "IN";
                            const matType = asnItem.materialType || asnItem.material_type || "";
                            if (origLine && origLine.batches && origLine.batches.length > 0) {
                              itemBatches = origLine.batches.map(bt => ({
                                batch_no: bt.batch_no || bt.batchNo,
                                packed_qty: bt.packed_qty || bt.qty || packedQtyToUse,
                                counted_qty: 0,
                                damaged: 0,
                                remark: "",
                                bin: (bt.bin && bt.bin !== 'TL01') ? bt.bin : itemBin,
                                bin_splits: [],
                                plant: itemPlant,
                                plant_code: itemPlant,
                                warehouse: itemWh,
                                country_of_origin: getCountryCode(bt.country_of_origin || bt.countryOfOrigin || defaultCountry) || defaultCountry,
                                material_type: bt.material_type || bt.materialType || matType,
                                touched: false,
                                unlisted: false
                              }));
                            } else if (asnItem.batches && asnItem.batches.length > 0) {
                              itemBatches = asnItem.batches.map(bt => ({
                                batch_no: bt.batchNo || bt.batch_no,
                                packed_qty: bt.qty || bt.packed_qty || packedQtyToUse,
                                counted_qty: 0,
                                damaged: 0,
                                remark: "",
                                bin: (bt.bin && bt.bin !== 'TL01') ? bt.bin : itemBin,
                                bin_splits: [],
                                plant: itemPlant,
                                plant_code: itemPlant,
                                warehouse: itemWh,
                                country_of_origin: getCountryCode(bt.country_of_origin || bt.countryOfOrigin || defaultCountry) || defaultCountry,
                                material_type: bt.material_type || bt.materialType || matType,
                                touched: false,
                                unlisted: false
                              }));
                            }

                            bx.lines.push({
                              id: newId, asn_item_id: asnItem.id, item_no: asnItem.itemNo, description: asnItem.description, uom: asnItem.uom,
                              po_qty: poQty, packed_qty: packedQtyToUse, counted_qty: 0, damaged: 0, remark: "", bin: itemBin, bin_splits: [],
                              plant: itemPlant, plant_code: itemPlant, warehouse: itemWh,
                              country_of_origin: defaultCountry,
                              material_type: matType,
                              unlisted: false, touched: false, batches: itemBatches
                            });
                          });
                          sel.value = "";
                          toast("Material added to box");
                        }}>+ Add Material</button>
                      </div>
                      <table className="miv-g">
                        <thead>
                          <tr>
                            <th style={{ width: '130px', maxWidth: '140px' }}>Material</th>
                            <th style={{ width: '55px' }}>Batch</th>
                            <th className="num" style={{ width: '38px' }}>UOM</th>
                            <th className="num" style={{ width: '55px' }}>Ordered</th>
                            <th className="num" style={{ width: '60px' }}>Prev. Shipped</th>
                            <th className="num" style={{ width: '50px' }}>Over %</th>
                            <th className="num" style={{ width: '55px' }}>Packed</th>
                            <th className="num" style={{ width: '70px' }}>Counted</th>
                            <th className="num" style={{ width: '65px' }}>Damaged</th>
                            <th style={{ width: '90px' }}>Plant</th>
                            <th style={{ minWidth: '150px', width: '160px' }}>Warehouse</th>
                            <th style={{ minWidth: '130px', width: '145px' }}>
                              Bin {b.lines.some(bl => isWarehouseBinRequired(bl.warehouse || resolveDefaultWarehouse(bl.plant || bl.plant_code || C.plant || C.plant_code, bl.confirmation_control_key != null ? bl.confirmation_control_key : C.confirmation_control_key))) && (
                                <span style={{ color: '#ef4444', fontWeight: 'bold' }}>*</span>
                              )}
                            </th>
                            <th style={{ width: '130px', minWidth: '120px' }}>
                              Country of Origin {b.lines.some(bl => isZFRM(bl) || (bl.batches && bl.batches.some(isZFRM))) && (
                                <span style={{ color: '#ef4444', fontWeight: 'bold' }}>*</span>
                              )}
                            </th>
                            <th style={{ width: '85px', textAlign: 'center' }}>Quick Fill</th>
                            <th style={{ width: '45px', textAlign: 'center' }}></th>
                          </tr>
                        </thead>
                        <tbody>
                          {b.lines.map(l => {
                            const linePlant = l.plant || l.plant_code || C.plant || C.plant_code || '';
                            const availWhs = getWarehousesForPlant(linePlant);
                            const defaultWh = resolveDefaultWarehouse(linePlant, l.confirmation_control_key != null ? l.confirmation_control_key : C.confirmation_control_key);
                            const selectedWh = l.warehouse || defaultWh;

                            return isBatched(l) ? (
                              <React.Fragment key={l.id}>
                                <tr className="miv-lhead">
                                  <td style={{ maxWidth: '140px', wordBreak: 'break-word' }}>
                                    <div className="mono" style={{ fontWeight: 600, fontSize: '12px' }}>{l.item_no}</div>
                                    <div className="miv-desc" style={{ fontSize: '11px', lineHeight: '1.25', whiteSpace: 'normal' }}>{l.description}</div>
                                  </td>
                                  <td><span className="miv-chip grey">{l.batches.length} batches</span></td>
                                  <td className="num">{l.uom}</td>
                                  <td className="num">{nf(l.po_qty)}</td>
                                  <td className="num" style={{ color: '#64748b' }}>{nf(l.already_shipped_qty || 0)}</td>
                                  <td className="num" style={{ color: '#64748b' }}>{l.unlimited_overdelivery ? '∞' : (l.overdelivery_tolerance != null ? `${l.overdelivery_tolerance}%` : '0%')}</td>
                                  <td className="num">{nf(linePacked(l))}</td>
                                  <td className="num" style={{ fontWeight: 600 }}>{nf(lineState(l).counted)}</td>
                                  <td className="num" style={{ fontWeight: 600, color: lineState(l).damaged > 0 ? '#b45309' : 'inherit' }}>{nf(lineState(l).damaged)}</td>
                                  <td className="mono" style={{ fontSize: '11px', color: '#4b5563' }}>{linePlant || "—"}</td>
                                  <td style={{ fontSize: '11px' }}>{selectedWh || "—"}</td>
                                  <td>{isWarehouseBinRequired(selectedWh, l.confirmation_control_key != null ? l.confirmation_control_key : C.confirmation_control_key) ? (l.bin || "—") : "—"}</td>
                                  <td></td>
                                  <td></td>
                                  <td style={{ textAlign: 'center' }}>
                                    <button
                                      type="button"
                                      className="miv-mini"
                                      style={{ color: '#ef4444', border: '1px solid #fee2e2', background: '#fef2f2', borderRadius: '4px', padding: '3px 7px', cursor: 'pointer' }}
                                      title="Remove Material"
                                      onClick={() => {
                                        if (window.confirm(`Are you sure you want to remove material ${l.item_no} from this box?`)) {
                                          updateC(c => {
                                            const bx = c.boxes.find(x => x.box_no === selBox);
                                            if (bx) bx.lines = bx.lines.filter(x => x.id !== l.id);
                                          });
                                        }
                                      }}
                                    >
                                      <i className="fas fa-trash-alt"></i>
                                    </button>
                                  </td>
                                </tr>
                                {l.batches.map(bt => {
                                  const batchPlant = bt.plant || bt.plant_code || linePlant || '';
                                  const batchWhs = getWarehousesForPlant(batchPlant);
                                  const defaultBatchWh = resolveDefaultWarehouse(batchPlant, bt.confirmation_control_key != null ? bt.confirmation_control_key : (l.confirmation_control_key != null ? l.confirmation_control_key : C.confirmation_control_key));
                                  const selectedBatchWh = bt.warehouse || selectedWh || defaultBatchWh;
                                  const hasMultiBins = bt.bin_splits && bt.bin_splits.length > 1;

                                  return (
                                    <React.Fragment key={bt.batch_no}>
                                      <tr className="miv-brow">
                                        <td className="miv-bcell" style={{ maxWidth: '140px' }}><span className="miv-bmark">└</span><span className="miv-desc" style={{ display: "inline" }}>batch</span></td>
                                        <td className="mono">{bt.batch_no}</td>
                                        <td></td><td></td><td></td><td></td>
                                        <td className="num">{nf(bt.packed_qty)}</td>
                                        <td className="num">
                                          {hasMultiBins ? (
                                            <span style={{ fontWeight: 600 }}>{nf(bt.counted_qty || 0)}</span>
                                          ) : (
                                            <input type="number" className="miv-cnt" value={bt.counted_qty != null ? bt.counted_qty : ''} placeholder="0"
                                              min="0"
                                              onChange={e => handleBatchCountedChange(l, bt, e.target.value)} />
                                          )}
                                        </td>
                                        <td className="num">
                                          <input type="number" className="miv-cnt" value={bt.damaged != null ? bt.damaged : ''} placeholder="0"
                                            min="0"
                                            max={bt.packed_qty}
                                            onChange={e => handleBatchDamagedChange(l, bt, e.target.value)} />
                                        </td>
                                        <td>
                                          <span className="mono" style={{ fontSize: '11px', color: '#334155', fontWeight: 600 }}>{batchPlant || "—"}</span>
                                        </td>
                                        <td>
                                          <span style={{ fontSize: '11px', color: '#334155' }}>{batchWhs.find(w => String(w.warehouseNo || '').trim() === String(selectedBatchWh || '').trim()) ? (batchWhs.find(w => String(w.warehouseNo || '').trim() === String(selectedBatchWh || '').trim()).warehouseNo + " - " + batchWhs.find(w => String(w.warehouseNo || '').trim() === String(selectedBatchWh || '').trim()).description) : (selectedBatchWh || "—")}</span>
                                        </td>
                                        <td>
                                          {!isWarehouseBinRequired(selectedBatchWh, bt.confirmation_control_key != null ? bt.confirmation_control_key : (l.confirmation_control_key != null ? l.confirmation_control_key : C.confirmation_control_key)) ? (
                                            <span className="mono" style={{ fontSize: '11px', color: '#94a3b8' }}>—</span>
                                          ) : hasMultiBins ? (
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                                              <span className="miv-chip green" style={{ fontSize: '10px', padding: '2px 5px' }}>{bt.bin_splits.length} Bins</span>
                                              <button
                                                type="button"
                                                className="miv-mini"
                                                style={{ padding: '2px 5px', fontSize: '10px', background: '#e0f2fe', color: '#0369a1', border: '1px solid #bae6fd', cursor: 'pointer' }}
                                                onClick={() => handleAddBinSplitForBatch(l, bt, selectedBatchWh)}
                                              >
                                                + Bin
                                              </button>
                                            </div>
                                          ) : (
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                                              <div style={{ flex: 1, minWidth: 0 }}>
                                                <BinField warehouseNo={selectedBatchWh || ''} value={bt.bin}
                                                  isInvalid={Boolean(isWarehouseBinRequired(selectedBatchWh, bt.confirmation_control_key != null ? bt.confirmation_control_key : (l.confirmation_control_key != null ? l.confirmation_control_key : C.confirmation_control_key)) && Math.max(0, (+bt.counted_qty || 0) - (+bt.damaged || 0)) > 0 && (!bt.bin || !bt.bin.trim()))}
                                                  onChange={v => updateC(c => {
                                                    const bx = c.boxes.find(x => x.box_no === selBox);
                                                    const ln = bx.lines.find(x => x.id === l.id);
                                                    const batch = ln.batches.find(x => x.batch_no === bt.batch_no);
                                                    batch.bin = v;
                                                    if (batch.bin_splits && batch.bin_splits[0]) {
                                                      batch.bin_splits[0].bin = v;
                                                    }
                                                    batch.touched = true;
                                                  })} />
                                              </div>
                                              <button
                                                type="button"
                                                className="miv-mini"
                                                title="Add multiple bins for this batch"
                                                style={{ padding: '2px 5px', fontSize: '10px', background: '#e0f2fe', color: '#0369a1', border: '1px solid #bae6fd', cursor: 'pointer', whiteSpace: 'nowrap' }}
                                                onClick={() => handleAddBinSplitForBatch(l, bt, selectedBatchWh)}
                                              >
                                                + Bin
                                              </button>
                                            </div>
                                          )}
                                        </td>
                                        <td>
                                          {(isZFRM(l) || isZFRM(bt)) ? (
                                            <select
                                              className="miv-cnt"
                                              style={{
                                                width: '120px',
                                                textAlign: 'left',
                                                fontSize: '11px',
                                                fontWeight: 'normal',
                                                padding: '4px 6px',
                                                cursor: 'pointer',
                                                borderColor: !(bt.country_of_origin || l.country_of_origin) ? '#f87171' : undefined
                                              }}
                                              value={bt.country_of_origin || l.country_of_origin || ""}
                                              onChange={e => {
                                                const val = e.target.value;
                                                updateC(c => {
                                                  const bx = c.boxes.find(x => x.box_no === selBox);
                                                  const ln = bx.lines.find(x => x.id === l.id);
                                                  const batch = ln.batches.find(x => x.batch_no === bt.batch_no);
                                                  batch.country_of_origin = val;
                                                  batch.touched = true;
                                                });
                                              }}
                                            >
                                              <option value="">-- Select Country * --</option>
                                              {countries.map(cty => {
                                                const cName = typeof cty === 'string' ? cty : cty.name;
                                                const cCode = typeof cty === 'string' ? getCountryCode(cty) : cty.code;
                                                return (
                                                  <option key={cCode || cName} value={cCode}>
                                                    {cName} ({cCode})
                                                  </option>
                                                );
                                              })}
                                            </select>
                                          ) : (
                                            <span className="mono" style={{ fontSize: '11px', color: '#94a3b8' }}>—</span>
                                          )}
                                        </td>
                                        <td style={{ textAlign: 'center' }}>
                                          <button
                                            type="button"
                                            className="miv-mini"
                                            style={{ background: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe', borderRadius: '4px', padding: '3px 8px', fontWeight: 600, fontSize: '11px', cursor: 'pointer', whiteSpace: 'nowrap' }}
                                            title="Fill declared batch quantity"
                                            onClick={() => updateC(c => {
                                              const bx = c.boxes.find(x => x.box_no === selBox);
                                              const ln = bx.lines.find(x => x.id === l.id);
                                              const batch = ln.batches.find(x => x.batch_no === bt.batch_no);
                                              const maxForThis = getMaxCountableForLine(ln, selBox);
                                              let otherBatchesCtd = 0;
                                              (ln.batches || []).forEach(b => {
                                                if (b.batch_no !== bt.batch_no) otherBatchesCtd += (b.counted_qty || 0);
                                              });
                                              const maxForBatch = maxForThis !== Infinity ? Math.max(0, maxForThis - otherBatchesCtd) : Infinity;
                                              const targetQty = maxForBatch !== Infinity ? Math.min(bt.packed_qty, maxForBatch) : bt.packed_qty;
                                              batch.counted_qty = targetQty;
                                              batch.damaged = Math.max(0, (bt.packed_qty || 0) - targetQty);
                                              if (batch.bin_splits && batch.bin_splits.length > 0) {
                                                batch.bin_splits[0].qty = targetQty;
                                                for (let i = 1; i < batch.bin_splits.length; i++) {
                                                  batch.bin_splits[i].qty = 0;
                                                }
                                              }
                                              batch.touched = true;
                                            })}
                                          >
                                            All {bt.packed_qty}
                                          </button>
                                        </td>
                                        <td></td>
                                      </tr>
                                      {hasMultiBins && bt.bin_splits.map((bs, bsi) => (
                                        <tr key={bs.id || bsi} style={{ background: '#f8fafc' }}>
                                          <td style={{ maxWidth: '140px', paddingLeft: '24px' }}>
                                            <span className="miv-bmark" style={{ color: '#0284c7' }}>└</span> <span style={{ fontSize: '11px', color: '#64748b' }}>Bin {bsi + 1}</span>
                                          </td>
                                          <td className="mono" style={{ fontSize: '11px', color: '#94a3b8' }}>—</td>
                                          <td className="num" style={{ fontSize: '11px', color: '#94a3b8' }}>{l.uom}</td>
                                          <td className="num" style={{ fontSize: '11px', color: '#94a3b8' }}>—</td>
                                          <td className="num" style={{ fontSize: '11px', color: '#94a3b8' }}>—</td>
                                          <td className="num" style={{ fontSize: '11px', color: '#94a3b8' }}>—</td>
                                          <td className="num" style={{ fontSize: '11px', color: '#94a3b8' }}>—</td>
                                          <td className="num">
                                            <input
                                              type="number"
                                              className="miv-cnt"
                                              value={bs.qty != null ? bs.qty : ''}
                                              placeholder="0"
                                              min="0"
                                              style={{ width: '65px', fontSize: '11px', padding: '3px 6px' }}
                                              onChange={e => handleBatchBinSplitQtyChange(l, bt, bsi, e.target.value)}
                                            />
                                          </td>
                                          <td className="num" style={{ fontSize: '11px', color: '#94a3b8' }}>—</td>
                                          <td className="mono" style={{ fontSize: '11px', color: '#64748b' }}>{batchPlant}</td>
                                          <td>
                                            <span style={{ fontSize: '11px', color: '#334155' }}>{batchWhs.find(w => String(w.warehouseNo || '').trim() === String((bs.warehouse || selectedBatchWh) || '').trim()) ? (batchWhs.find(w => String(w.warehouseNo || '').trim() === String((bs.warehouse || selectedBatchWh) || '').trim()).warehouseNo + " - " + batchWhs.find(w => String(w.warehouseNo || '').trim() === String((bs.warehouse || selectedBatchWh) || '').trim()).description) : ((bs.warehouse || selectedBatchWh) || "—")}</span>
                                          </td>
                                          <td>
                                            <BinField
                                              warehouseNo={bs.warehouse || selectedBatchWh}
                                              value={bs.bin || ''}
                                              isInvalid={Boolean((+bs.qty > 0) && (!bs.bin || !bs.bin.trim()))}
                                              onChange={v => updateC(c => {
                                                const bx = c.boxes.find(x => x.box_no === selBox);
                                                const ln = bx.lines.find(x => x.id === l.id);
                                                const batch = ln.batches.find(x => x.batch_no === bt.batch_no);
                                                const split = batch.bin_splits[bsi];
                                                if (split) {
                                                  split.bin = v;
                                                  batch.bin = batch.bin_splits.map(s => s.bin).filter(Boolean).join(', ');
                                                  batch.touched = true;
                                                }
                                              })}
                                            />
                                          </td>
                                          <td></td>
                                          <td></td>
                                          <td style={{ textAlign: 'center' }}>
                                            <button
                                              type="button"
                                              className="miv-mini"
                                              style={{ color: '#ef4444', border: '1px solid #fee2e2', background: '#fef2f2', borderRadius: '4px', padding: '3px 7px', cursor: 'pointer', fontSize: '12px' }}
                                              title="Remove this Bin split"
                                              onClick={() => removeBinSplitForBatch(l, bt, bsi)}
                                            >
                                              <i className="fas fa-trash-alt"></i>
                                            </button>
                                          </td>
                                        </tr>
                                      ))}
                                      {bt.damaged > 0 && (
                                        <tr style={{ background: '#fff7ed', borderBottom: '1px solid #ffedd5' }}>
                                          <td style={{ maxWidth: '140px', paddingLeft: '24px' }}>
                                            <span className="miv-bmark" style={{ color: '#d97706' }}>└</span>{' '}
                                            <span style={{ fontSize: '11px', fontWeight: 600, color: '#b45309' }}>
                                              Bin {(hasMultiBins ? bt.bin_splits.length : 1) + 1}
                                            </span>
                                            <span className="badge bg-warning text-dark ms-1" style={{ fontSize: '9px', fontWeight: 700 }}>Damaged</span>
                                          </td>
                                          <td className="mono" style={{ fontSize: '11px', color: '#94a3b8' }}>—</td>
                                          <td className="num" style={{ fontSize: '11px', color: '#94a3b8' }}>{l.uom}</td>
                                          <td className="num" style={{ fontSize: '11px', color: '#94a3b8' }}>—</td>
                                          <td className="num" style={{ fontSize: '11px', color: '#94a3b8' }}>—</td>
                                          <td className="num" style={{ fontSize: '11px', color: '#94a3b8' }}>—</td>
                                          <td className="num" style={{ fontSize: '11px', color: '#94a3b8' }}>—</td>
                                          <td className="num">
                                            <input
                                              type="number"
                                              className="miv-cnt"
                                              value={bt.damaged}
                                              disabled
                                              style={{ width: '65px', fontSize: '11px', padding: '3px 6px', background: '#fef3c7', color: '#b45309', fontWeight: 700, border: '1px solid #fde68a' }}
                                              title="Damaged quantity routed to blocked bin"
                                            />
                                          </td>
                                          <td className="num" style={{ fontSize: '11px', color: '#b45309', fontWeight: 700 }}>{nf(bt.damaged)}</td>
                                          <td className="mono" style={{ fontSize: '11px', color: '#64748b' }}>{batchPlant}</td>
                                          <td>
                                            <span style={{ fontSize: '11px', color: '#334155' }}>{batchWhs.find(w => String(w.warehouseNo || '').trim() === String((bt.damaged_warehouse || selectedBatchWh) || '').trim()) ? (batchWhs.find(w => String(w.warehouseNo || '').trim() === String((bt.damaged_warehouse || selectedBatchWh) || '').trim()).warehouseNo + " - " + batchWhs.find(w => String(w.warehouseNo || '').trim() === String((bt.damaged_warehouse || selectedBatchWh) || '').trim()).description) : ((bt.damaged_warehouse || selectedBatchWh) || "—")}</span>
                                          </td>
                                          <td>
                                            <span className="mono" style={{ fontSize: '11px', color: '#94a3b8' }}>—</span>
                                          </td>
                                          <td>
                                            {(isZFRM(l) || isZFRM(bt)) ? (
                                              <span style={{ fontSize: '11px', fontWeight: 600, color: '#334155' }}>
                                                {bt?.country_of_origin || l.country_of_origin || "—"}
                                              </span>
                                            ) : (
                                              <span className="mono" style={{ fontSize: '11px', color: '#94a3b8' }}>—</span>
                                            )}
                                          </td>
                                          <td></td>
                                        </tr>
                                      )}
                                    </React.Fragment>
                                  );
                                })}
                              </React.Fragment>
                            ) : (() => {
                              const hasMultiBins = l.bin_splits && l.bin_splits.length > 1;

                              return (
                                <React.Fragment key={l.id}>
                                  <tr>
                                    <td style={{ maxWidth: '140px', wordBreak: 'break-word' }}>
                                      <div className="mono" style={{ fontWeight: 600, fontSize: '12px' }}>{l.item_no}</div>
                                      <div className="miv-desc" style={{ fontSize: '11px', lineHeight: '1.25', whiteSpace: 'normal' }}>{l.description}</div>
                                    </td>
                                    <td className="mono">—</td>
                                    <td className="num">{l.uom}</td>
                                    <td className="num">{nf(l.po_qty)}</td>
                                    <td className="num" style={{ color: '#64748b' }}>{nf(l.already_shipped_qty || 0)}</td>
                                    <td className="num" style={{ color: '#64748b' }}>{l.unlimited_overdelivery ? '∞' : (l.overdelivery_tolerance != null ? `${l.overdelivery_tolerance}%` : '0%')}</td>
                                    <td className="num">{nf(l.packed_qty)}</td>
                                    <td className="num">
                                      {hasMultiBins ? (
                                        <span style={{ fontWeight: 600 }}>{nf(l.counted_qty || 0)}</span>
                                      ) : (
                                        <input type="number" className="miv-cnt" value={l.counted_qty != null ? l.counted_qty : ''} placeholder="0"
                                          min="0"
                                          max={getMaxCountableForLine(l, selBox) !== Infinity ? getMaxCountableForLine(l, selBox) : undefined}
                                          onChange={e => handleLineCountedChange(l, e.target.value)} />
                                      )}
                                    </td>
                                    <td className="num">
                                      <input type="number" className="miv-cnt" value={l.damaged != null ? l.damaged : ''} placeholder="0"
                                        min="0"
                                        max={l.packed_qty}
                                        onChange={e => handleLineDamagedChange(l, e.target.value)} />
                                    </td>
                                    <td>
                                      <span className="mono" style={{ fontSize: '11px', color: '#334155', fontWeight: 600 }}>{linePlant || "—"}</span>
                                    </td>
                                    <td>
                                      <span style={{ fontSize: '11px', color: '#334155' }}>{availWhs.find(w => String(w.warehouseNo || '').trim() === String(selectedWh || '').trim()) ? (availWhs.find(w => String(w.warehouseNo || '').trim() === String(selectedWh || '').trim()).warehouseNo + " - " + availWhs.find(w => String(w.warehouseNo || '').trim() === String(selectedWh || '').trim()).description) : (selectedWh || "—")}</span>
                                    </td>
                                    <td>
                                      {!isWarehouseBinRequired(selectedWh, l.confirmation_control_key != null ? l.confirmation_control_key : C.confirmation_control_key) ? (
                                        <span className="mono" style={{ fontSize: '11px', color: '#94a3b8' }}>—</span>
                                      ) : hasMultiBins ? (
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                                          <span className="miv-chip green" style={{ fontSize: '10.5px', padding: '2px 6px' }}>{l.bin_splits.length} Bins</span>
                                          <button
                                            type="button"
                                            className="miv-mini"
                                            style={{ padding: '2px 5px', fontSize: '10px', background: '#e0f2fe', color: '#0369a1', border: '1px solid #bae6fd', cursor: 'pointer' }}
                                            title="Add another bin"
                                            onClick={() => handleAddBinSplit(l, selectedWh)}
                                          >
                                            + Bin
                                          </button>
                                        </div>
                                      ) : (
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                                            <div style={{ flex: 1, minWidth: 0 }}>
                                              <BinField warehouseNo={selectedWh || ''} value={l.bin}
                                                isInvalid={Boolean(isWarehouseBinRequired(selectedWh, l.confirmation_control_key != null ? l.confirmation_control_key : C.confirmation_control_key) && Math.max(0, (+l.counted_qty || 0) - (+l.damaged || 0)) > 0 && (!l.bin || !l.bin.trim()))}
                                                onChange={v => updateC(c => {
                                                const bx = c.boxes.find(x => x.box_no === selBox);
                                                const ln = bx.lines.find(x => x.id === l.id);
                                                ln.bin = v;
                                                if (ln.bin_splits && ln.bin_splits[0]) {
                                                  ln.bin_splits[0].bin = v;
                                                }
                                                ln.touched = true;
                                              })} />
                                          </div>
                                          <button
                                            type="button"
                                            className="miv-mini"
                                            title="Add multiple bins for this material"
                                            style={{ padding: '2px 5px', fontSize: '10px', background: '#e0f2fe', color: '#0369a1', border: '1px solid #bae6fd', cursor: 'pointer', whiteSpace: 'nowrap' }}
                                            onClick={() => handleAddBinSplit(l, selectedWh)}
                                          >
                                            + Bin
                                          </button>
                                        </div>
                                      )}
                                    </td>
                                    <td>
                                      {isZFRM(l) ? (
                                        <select
                                          className="miv-cnt"
                                          style={{
                                            width: '120px',
                                            textAlign: 'left',
                                            fontSize: '11px',
                                            fontWeight: 'normal',
                                            padding: '4px 6px',
                                            cursor: 'pointer',
                                            borderColor: !l.country_of_origin ? '#f87171' : undefined
                                          }}
                                          value={l.country_of_origin || ""}
                                          onChange={e => {
                                            const val = e.target.value;
                                            updateC(c => {
                                              const bx = c.boxes.find(x => x.box_no === selBox);
                                              const ln = bx.lines.find(x => x.id === l.id);
                                              ln.country_of_origin = val;
                                              ln.touched = true;
                                            });
                                          }}
                                        >
                                          <option value="">-- Select Country * --</option>
                                          {countries.map(cty => {
                                            const cName = typeof cty === 'string' ? cty : cty.name;
                                            const cCode = typeof cty === 'string' ? getCountryCode(cty) : cty.code;
                                            return (
                                              <option key={cCode || cName} value={cCode}>
                                                {cName} ({cCode})
                                              </option>
                                            );
                                          })}
                                        </select>
                                      ) : (
                                        <span className="mono" style={{ fontSize: '11px', color: '#94a3b8' }}>—</span>
                                      )}
                                    </td>
                                    <td style={{ textAlign: 'center' }}>
                                      <button
                                        type="button"
                                        className="miv-mini"
                                        title="Fill declared quantity"
                                        style={{ background: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe', borderRadius: '4px', padding: '3px 8px', fontWeight: 600, fontSize: '11px', cursor: 'pointer', whiteSpace: 'nowrap' }}
                                        onClick={() => updateC(c => {
                                          const bx = c.boxes.find(x => x.box_no === selBox);
                                          const ln = bx.lines.find(x => x.id === l.id);
                                          const maxForBox = getMaxCountableForLine(ln, selBox);
                                          const targetQty = maxForBox !== Infinity ? Math.min(l.packed_qty, maxForBox) : l.packed_qty;
                                          ln.counted_qty = targetQty;
                                          ln.damaged = Math.max(0, (l.packed_qty || 0) - targetQty);
                                          if (ln.bin_splits && ln.bin_splits.length > 0) {
                                            ln.bin_splits[0].qty = targetQty;
                                            for (let i = 1; i < ln.bin_splits.length; i++) {
                                              ln.bin_splits[i].qty = 0;
                                            }
                                          }
                                          ln.touched = true;
                                        })}
                                      >
                                        All {l.packed_qty}
                                      </button>
                                    </td>
                                    <td style={{ textAlign: 'center' }}>
                                      <button
                                        type="button"
                                        className="miv-mini"
                                        style={{ color: '#ef4444', border: '1px solid #fee2e2', background: '#fef2f2', borderRadius: '4px', padding: '3px 7px', cursor: 'pointer' }}
                                        title="Remove Material"
                                        onClick={() => {
                                          if (window.confirm(`Are you sure you want to remove material ${l.item_no} from this box?`)) {
                                            updateC(c => {
                                              const bx = c.boxes.find(x => x.box_no === selBox);
                                              if (bx) bx.lines = bx.lines.filter(x => x.id !== l.id);
                                            });
                                          }
                                        }}
                                      >
                                        <i className="fas fa-trash-alt"></i>
                                      </button>
                                    </td>
                                  </tr>
                                  {hasMultiBins && l.bin_splits.map((bs, bsi) => (
                                    <tr key={bs.id || bsi} style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                                      <td style={{ maxWidth: '140px', paddingLeft: '20px' }}>
                                        <span className="miv-bmark" style={{ color: '#0284c7' }}>└</span> <span style={{ fontSize: '11px', fontWeight: 600, color: '#334155' }}>Bin {bsi + 1}</span>
                                      </td>
                                      <td className="mono" style={{ fontSize: '11px', color: '#94a3b8' }}>—</td>
                                      <td className="num" style={{ fontSize: '11px', color: '#94a3b8' }}>{l.uom}</td>
                                      <td className="num" style={{ fontSize: '11px', color: '#94a3b8' }}>—</td>
                                      <td className="num" style={{ fontSize: '11px', color: '#94a3b8' }}>—</td>
                                      <td className="num" style={{ fontSize: '11px', color: '#94a3b8' }}>—</td>
                                      <td className="num" style={{ fontSize: '11px', color: '#94a3b8' }}>—</td>
                                      <td className="num">
                                        <input
                                          type="number"
                                          className="miv-cnt"
                                          value={bs.qty != null ? bs.qty : ''}
                                          placeholder="0"
                                          min="0"
                                          style={{ width: '65px', fontSize: '11px', padding: '3px 6px' }}
                                          onChange={e => handleLineBinSplitQtyChange(l, bsi, e.target.value)}
                                        />
                                      </td>
                                      <td className="num" style={{ fontSize: '11px', color: '#94a3b8' }}>—</td>
                                      <td className="mono" style={{ fontSize: '11px', color: '#64748b' }}>{linePlant}</td>
                                      <td>
                                        <span style={{ fontSize: '11px', color: '#334155' }}>{availWhs.find(w => String(w.warehouseNo || '').trim() === String((bs.warehouse || selectedWh) || '').trim()) ? (availWhs.find(w => String(w.warehouseNo || '').trim() === String((bs.warehouse || selectedWh) || '').trim()).warehouseNo + " - " + availWhs.find(w => String(w.warehouseNo || '').trim() === String((bs.warehouse || selectedWh) || '').trim()).description) : ((bs.warehouse || selectedWh) || "—")}</span>
                                      </td>
                                      <td>
                                        <BinField
                                          warehouseNo={bs.warehouse || selectedWh}
                                          value={bs.bin || ''}
                                          isInvalid={Boolean((+bs.qty > 0) && (!bs.bin || !bs.bin.trim()))}
                                          onChange={v => updateC(c => {
                                            const bx = c.boxes.find(x => x.box_no === selBox);
                                            const ln = bx.lines.find(x => x.id === l.id);
                                            const split = ln.bin_splits[bsi];
                                            if (split) {
                                              split.bin = v;
                                              ln.bin = ln.bin_splits.map(s => s.bin).filter(Boolean).join(', ');
                                              ln.touched = true;
                                            }
                                          })}
                                        />
                                      </td>
                                      <td></td>
                                      <td></td>
                                      <td style={{ textAlign: 'center' }}>
                                        <button
                                          type="button"
                                          className="miv-mini"
                                          style={{ color: '#ef4444', border: '1px solid #fee2e2', background: '#fef2f2', borderRadius: '4px', padding: '3px 7px', cursor: 'pointer', fontSize: '12px' }}
                                          title="Remove this Bin split"
                                          onClick={() => removeBinSplit(l, bsi)}
                                        >
                                          <i className="fas fa-trash-alt"></i>
                                        </button>
                                      </td>
                                    </tr>
                                  ))}
                                  {l.damaged > 0 && (
                                    <tr style={{ background: '#fff7ed', borderBottom: '1px solid #ffedd5' }}>
                                      <td style={{ maxWidth: '140px', paddingLeft: '20px' }}>
                                        <span className="miv-bmark" style={{ color: '#d97706' }}>└</span>{' '}
                                        <span style={{ fontSize: '11px', fontWeight: 600, color: '#b45309' }}>
                                          Bin {(hasMultiBins ? l.bin_splits.length : 1) + 1}
                                        </span>
                                        <span className="badge bg-warning text-dark ms-1" style={{ fontSize: '9px', fontWeight: 700 }}>Damaged</span>
                                      </td>
                                      <td className="mono" style={{ fontSize: '11px', color: '#94a3b8' }}>—</td>
                                      <td className="num" style={{ fontSize: '11px', color: '#94a3b8' }}>{l.uom}</td>
                                      <td className="num" style={{ fontSize: '11px', color: '#94a3b8' }}>—</td>
                                      <td className="num" style={{ fontSize: '11px', color: '#94a3b8' }}>—</td>
                                      <td className="num" style={{ fontSize: '11px', color: '#94a3b8' }}>—</td>
                                      <td className="num" style={{ fontSize: '11px', color: '#94a3b8' }}>—</td>
                                      <td className="num">
                                        <input
                                          type="number"
                                          className="miv-cnt"
                                          value={l.damaged}
                                          disabled
                                          style={{ width: '65px', fontSize: '11px', padding: '3px 6px', background: '#fef3c7', color: '#b45309', fontWeight: 700, border: '1px solid #fde68a' }}
                                          title="Damaged quantity routed to blocked bin"
                                        />
                                      </td>
                                      <td className="num" style={{ fontSize: '11px', color: '#b45309', fontWeight: 700 }}>{nf(l.damaged)}</td>
                                      <td className="mono" style={{ fontSize: '11px', color: '#64748b' }}>{linePlant}</td>
                                      <td>
                                        <span style={{ fontSize: '11px', color: '#334155' }}>{availWhs.find(w => String(w.warehouseNo || '').trim() === String((l.damaged_warehouse || selectedWh) || '').trim()) ? (availWhs.find(w => String(w.warehouseNo || '').trim() === String((l.damaged_warehouse || selectedWh) || '').trim()).warehouseNo + " - " + availWhs.find(w => String(w.warehouseNo || '').trim() === String((l.damaged_warehouse || selectedWh) || '').trim()).description) : ((l.damaged_warehouse || selectedWh) || "—")}</span>
                                      </td>
                                      <td>
                                        <span className="mono" style={{ fontSize: '11px', color: '#94a3b8' }}>—</span>
                                      </td>
                                      <td>
                                        {isZFRM(l) ? (
                                          <span style={{ fontSize: '11px', fontWeight: 600, color: '#334155' }}>
                                            {l.country_of_origin || "—"}
                                          </span>
                                        ) : (
                                          <span className="mono" style={{ fontSize: '11px', color: '#94a3b8' }}>—</span>
                                        )}
                                      </td>
                                      <td></td>
                                    </tr>
                                  )}
                                </React.Fragment>
                              );
                            })();
                          })}
                        </tbody>
                      </table>
                      <div className="miv-foot">
                        <button className="miv-pb go" onClick={() => markBoxCounted(b.box_no)}>
                          {b.counted ? "Re-confirm this box" : "Mark this box counted"}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })() : (
                <div className="miv-empty">Select a box from the list on the left to start counting its contents.</div>
              )}
            </div>
          </div>
        );
      })()}

      {C.stage === "reconcile" && (
        <div className="miv-card">
          <header>
            <h2>Step 3 — Reconcile &amp; decide</h2>
            <span className={`miv-chip ${C.auto_approved ? "green" : (C.hold && !C.hold.released_at && !C.decision) ? "red" : "blue"}`}>
              {C.auto_approved ? "Auto approved" : (C.hold && !C.hold.released_at && !C.decision) ? "Awaiting approval" : "Decided"}
            </span>
          </header>
          <div className="miv-card-body">
            {C.auto_approved ? (
              <div className="miv-good"><b style={{ fontSize: "15px" }}>AUTO APPROVED</b><br />Every box reconciled and intact on quantity. Reference <span className="mono">{C.auto_approved.ref}</span>.</div>
            ) : (C.hold && !C.decision) ? (
              <div className="miv-danger"><b style={{ fontSize: "15px" }}>ON HOLD — {C.hold.reasons.length} discrepanc{C.hold.reasons.length === 1 ? "y" : "ies"}</b><br />
                Hold <span className="mono">{C.hold.id}</span> raised. The hold lifts only when the approval is granted.
                <ul style={{ margin: "10px 0 0", paddingLeft: "20px", lineHeight: "1.6" }}>
                  {C.hold.reasons.map((r, i) => <li key={i} style={{ marginBottom: "4px" }}>{r}</li>)}
                </ul>
              </div>
            ) : C.decision ? (
              <div className={C.decision.action === "accept" ? "miv-good" : "miv-danger"}>
                <b>{C.decision.action === "accept" ? "Approved" : "Approval refused"}</b> by {C.decision.by} — {C.decision.reason}.
              </div>
            ) : null}

            <div className="miv-tally" style={{ marginTop: "16px" }}>
              <div className="miv-t3 b-ink"><label>Units counted</label><b>{nf(s.countedUnits)}</b><small>of {nf(s.expectedUnits)} declared</small></div>
              <div className="miv-t3"><label>Matched</label><b>{s.matched}</b><small>lines</small></div>
              <div className="miv-t3 b-amber"><label>Short</label><b>{s.short}</b><small>lines</small></div>
              <div className="miv-t3 b-iron"><label>Excess</label><b>{s.excess}</b><small>lines</small></div>
              <div className="miv-t3 b-iron"><label>Damaged</label><b>{s.damaged}</b><small>units</small></div>
              <div className="miv-t3 b-blue"><label>Slip vs PO</label><b>{s.poIssues}</b><small>lines differ</small></div>
              <div className="miv-t3 b-iron"><label>Seals broken</label><b>{s.sealBroken}</b><small>boxes</small></div>
            </div>
            <div style={{ marginTop: "16px" }}>
              <table className="miv-g">
                <thead>
                  <tr><th>Materials (Aggregated)</th><th>Found In</th><th className="num">UOM</th><th className="num">Ordered</th><th className="num">Packed</th><th className="num">Counted</th><th className="num">Damaged</th><th className="num">vs Slip</th><th className="num">Slip vs PO</th><th>Status</th></tr>
                </thead>
                <tbody>
                  {getAggregatedLines().map((l, i) => (
                    <tr key={i}>
                      <td><div className="mono" style={{ fontWeight: 600 }}>{l.item_no}</div><div className="miv-desc">{l.description}</div></td>
                      <td><div className="miv-desc">{l.boxes.length > 0 ? l.boxes.join(', ') : 'None'}</div></td>
                      <td className="num">{l.uom}</td>
                      <td className="num">{nf(l.po_qty)}</td>
                      <td className="num">{nf(l.packed_qty)}</td>
                      <td className="num" style={{ fontWeight: 600 }}>{nf(l.counted_qty)}</td>
                      <td className="num">{l.damaged > 0 ? <span style={{ color: "var(--iron)" }}>{nf(l.damaged)}</span> : "—"}</td>
                      <td className="num">{l.vsSlip === 0 ? <span style={{ color: "var(--muted)" }}>0</span> : <span style={{ color: l.vsSlip < 0 ? "var(--amber)" : "var(--iron)", fontWeight: 600 }}>{l.vsSlip > 0 ? "+" : ""}{nf(l.vsSlip)}</span>}</td>
                      <td className="num">{l.vsPO === 0 ? <span style={{ color: "var(--muted)" }}>0</span> : <span style={{ color: "var(--blue)", fontWeight: 600 }}>{l.vsPO > 0 ? "+" : ""}{nf(l.vsPO)}</span>}</td>
                      <td>{l.vsSlip === 0 ? <span className="miv-chip green">OK</span> : l.vsSlip < 0 ? <span className="miv-chip amber">Short</span> : <span className="miv-chip red">Excess</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="miv-foot">
              {C.decision ? (
                <>
                  <button className="miv-pb go big" onClick={() => goto("outcome")}>Continue to {C.decision.action === "accept" ? "inward" : "return"}</button>
                  <button className="miv-pb" onClick={() => updateC(c => c.decision = null)}>Change decision</button>
                </>
              ) : C.auto_approved ? (
                <>
                  {/* The outcome stage only renders once C.decision is set (it reads
                      C.decision.action to pick accept vs reject) — reconcile() already sets
                      this alongside auto_approved on the normal path, but "Change decision"
                      clears decision while leaving auto_approved untouched, which otherwise
                      left this button navigating to a stage with nothing to render. */}
                  <button className="miv-pb go big" onClick={() => updateC(c => {
                    c.decision = { action: "accept", by: "System", reason: "Auto-approved: exact match and seals intact", automatic: true };
                    c.stage = "outcome";
                  })}>Start inward — nothing to approve</button>
                  <button className="miv-pb" onClick={() => { updateC(c => { c.stage = "count"; c.auto_approved = null; }); }}>Re-open counting</button>
                </>
              ) : (
                <>
                  <button className="miv-pb go big" onClick={() => askDecision("accept")}>Approve — release the hold</button>
                  <button className="miv-pb warn big" onClick={() => askDecision("reject")}>Refuse — return to vendor</button>
                  <button className="miv-pb" onClick={() => { updateC(c => { c.stage = "count"; c.hold = null; c.approval = null; c.vendor_share = null; }); }}>Re-open counting</button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {C.stage === "outcome" && C.decision?.action === "accept" && (
        <div className="miv-card">
          <header><h2>Step 5 — Inward to warehouse</h2><span className="miv-chip green">{C.decision.automatic ? "Cleared automatically" : "Accepted"}</span></header>
          <div className="miv-card-body">
            <div className={C.decision.automatic ? "miv-good" : "miv-warnbox"}>
              {C.decision.automatic ? <b>AUTO APPROVED. Every box reconciled.</b> : <b>Approved by {C.decision.by} — {C.decision.reason}.</b>}
            </div>
            {C.inward && <div className="miv-good" style={{ marginTop: "14px" }}><b>Inward raised.</b> {C.inward.grn_no} into {C.location}. {nf(C.inward.units)} units putaway.</div>}

            {C.doc_type_code && (
              <div className="miv-desc" style={{ marginTop: "10px" }}>
                Document type: <b>{C.doc_type_code}</b>{C.doc_type_description ? ` — ${C.doc_type_description}` : ''}
                {C.raw_material
                  ? ' · raw material — goods must be put away to a warehouse bin.'
                  : ' · not raw material — location-only putaway, no bin required.'}
              </div>
            )}

            {C.raw_material && (
              <div style={{ marginTop: "14px", maxWidth: 320 }}>
                <label style={{ fontSize: 11, fontWeight: 700, color: "var(--ink-soft, #6b7a78)", display: "block", marginBottom: 4 }}>Receiving warehouse</label>
                <select className="miv-cnt" style={{ width: "100%", textAlign: "left" }} value={C.receiving_warehouse || ""}
                  disabled={!!C.inward}
                  onChange={(e) => updateC(c => { c.receiving_warehouse = e.target.value; })}>
                  <option value="">— Select warehouse —</option>
                  <option value="CN01">CN01 — Consumables Storage Location</option>
                  {warehouses.filter(w => {
                    const plant = C.plant || C.plant_code;
                    if (plant && w.plantCode) return w.plantCode === plant;
                    if (C.doc_type_code === 'ZFNB') return w.warehouseNo === '210';
                    if (C.doc_type_code === 'ZFRM') return w.warehouseNo === '200';
                    if (C.doc_type_code === 'ZFCP') return w.warehouseNo === '220';
                    return true;
                  }).map(w => <option key={w.warehouseNo} value={w.warehouseNo}>{w.description} ({w.warehouseNo})</option>)}
                </select>
                {!C.receiving_warehouse && <div className="miv-desc" style={{ marginTop: 4 }}>Pick a warehouse to enable bin lookup below.</div>}
              </div>
            )}

            <table className="miv-g" style={{ marginTop: "14px" }}>
              <thead>
                <tr>
                  <th>Box</th>
                  <th>Material</th>
                  <th>Batch</th>
                  <th className="num">UOM</th>
                  <th className="num">Counted</th>
                  <th className="num">Damaged</th>
                  <th className="num">To putaway</th>
                  <th>
                    Bin {allLines().some(({ line }) => isWarehouseBinRequired(line.warehouse || C.receiving_warehouse, line.confirmation_control_key != null ? line.confirmation_control_key : C.confirmation_control_key)) && (
                      <span style={{ color: '#ef4444' }}>*</span>
                    )}
                  </th>
                </tr>
              </thead>
              <tbody>
                {allLines().map(({ box, line }) => {
                  const targetWh = line.warehouse || C.receiving_warehouse;
                  const lineConfKey = line.confirmation_control_key != null ? line.confirmation_control_key : C.confirmation_control_key;
                  const binRequired = isWarehouseBinRequired(targetWh, lineConfKey);

                  if (isBatched(line)) {
                    return line.batches.map(bt => {
                      const btCounted = bt.counted_qty != null ? bt.counted_qty : ((C.inward || C.completed) ? (bt.packed_qty != null ? bt.packed_qty : (line.counted_qty || line.packed_qty)) : 0);
                      const btDamaged = bt.damaged || 0;
                      const acc = Math.max(0, (+btCounted || 0) - (+btDamaged || 0));
                      if (acc <= 0 && !(C.inward || C.completed)) return null;
                      const btWh = bt.warehouse || targetWh;
                      const btConfKey = bt.confirmation_control_key != null ? bt.confirmation_control_key : lineConfKey;
                      const btBinRequired = isWarehouseBinRequired(btWh, btConfKey);

                      return <tr key={`${line.id}-${bt.batch_no}`}>
                        <td className="mono">{box.box_no}</td>
                        <td><div className="mono" style={{ fontWeight: 600 }}>{line.item_no}</div><div className="miv-desc">{line.description}</div></td>
                        <td className="mono">{bt.batch_no}</td>
                        <td className="num">{line.uom}</td>
                        <td className="num">{nf(btCounted)}</td>
                        <td className="num">{btDamaged > 0 ? <span style={{ color: "var(--iron)" }}>{nf(btDamaged)}</span> : "—"}</td>
                        <td className="num" style={{ fontWeight: 600 }}>{nf(acc > 0 ? acc : btCounted)}</td>
                        <td>
                          {!btBinRequired ? (
                            <span className="mono" style={{ fontSize: '11px', color: '#94a3b8' }}>—</span>
                          ) : bt.bin_splits && bt.bin_splits.length > 1 ? (
                            <div>
                              {bt.bin_splits.map((s, idx) => (
                                <div key={idx} style={{ fontSize: '11px', whiteSpace: 'nowrap', marginBottom: '2px' }}>
                                  <span className="mono" style={{ fontWeight: 600, color: !s.bin ? '#ef4444' : 'inherit' }}>{s.bin || '(unassigned *)'}</span>: {nf(s.qty)} {line.uom}
                                </div>
                              ))}
                            </div>
                          ) : (
                            <BinField warehouseNo={C.receiving_warehouse || line.warehouse} value={bt.bin}
                              isInvalid={!bt.bin || !bt.bin.trim()}
                              disabled={!!C.inward}
                              onChange={(v) => updateC(c => {
                                const bx = c.boxes.find(x => x.box_no === box.box_no);
                                const ln = bx.lines.find(x => x.id === line.id);
                                const batch = ln.batches.find(x => x.batch_no === bt.batch_no);
                                batch.bin = v;
                              })} />
                          )}
                        </td>
                      </tr>;
                    });
                  } else {
                    const st = lineState(line);
                    const acc = (st.accepted > 0) ? st.accepted : ((C.inward || C.completed) ? (line.packed_qty || line.po_qty) : 0);
                    if (acc <= 0 && !(C.inward || C.completed)) return null;
                    return <tr key={line.id}>
                      <td className="mono">{box.box_no}</td>
                      <td><div className="mono" style={{ fontWeight: 600 }}>{line.item_no}</div><div className="miv-desc">{line.description}</div></td>
                      <td className="mono"><span style={{ color: "#BFCAC8" }}>not tracked</span></td>
                      <td className="num">{line.uom}</td>
                      <td className="num">{nf(st.counted || acc)}</td>
                      <td className="num">{st.damaged > 0 ? <span style={{ color: "var(--iron)" }}>{nf(st.damaged)}</span> : "—"}</td>
                      <td className="num" style={{ fontWeight: 600 }}>{nf(acc)}</td>
                      <td>
                        {!binRequired ? (
                          <span className="mono" style={{ fontSize: '11px', color: '#94a3b8' }}>—</span>
                        ) : line.bin_splits && line.bin_splits.length > 1 ? (
                          <div>
                            {line.bin_splits.map((s, idx) => (
                              <div key={idx} style={{ fontSize: '11px', whiteSpace: 'nowrap', marginBottom: '2px' }}>
                                <span className="mono" style={{ fontWeight: 600, color: !s.bin ? '#ef4444' : 'inherit' }}>{s.bin || '(unassigned *)'}</span>: {nf(s.qty)} {line.uom}
                              </div>
                            ))}
                          </div>
                        ) : (
                          <BinField warehouseNo={C.receiving_warehouse || line.warehouse} value={line.bin}
                            isInvalid={!line.bin || !line.bin.trim()}
                            disabled={!!C.inward}
                            onChange={(v) => updateC(c => {
                              const bx = c.boxes.find(x => x.box_no === box.box_no);
                              const ln = bx.lines.find(x => x.id === line.id);
                              ln.bin = v;
                            })} />
                        )}
                      </td>
                    </tr>;
                  }
                })}
              </tbody>
            </table>

            <div className="miv-foot">
              <button className="miv-pb go big" disabled={isSubmitting || !!C.inward} onClick={() => {
                if (isSubmitting || C.inward) return;

                // Validate that all accepted materials have a bin assigned
                const unassignedItems = [];
                allLines().forEach(({ box, line }) => {
                  const targetWh = line.warehouse || C.receiving_warehouse;
                  const lineConfKey = line.confirmation_control_key != null ? line.confirmation_control_key : C.confirmation_control_key;
                  const itemLabel = `${box.box_no} / ${line.item_no || line.description}`;
                  if (isBatched(line)) {
                    line.batches.forEach(bt => {
                      const btWh = bt.warehouse || targetWh;
                      const btConfKey = bt.confirmation_control_key != null ? bt.confirmation_control_key : lineConfKey;
                      if (!isWarehouseBinRequired(btWh, btConfKey)) return;
                      const acc = Math.max(0, (+bt.counted_qty || 0) - (+bt.damaged || 0));
                      if (acc > 0) {
                        if (bt.bin_splits && bt.bin_splits.length > 1) {
                          if (bt.bin_splits.some(s => (+s.qty || 0) > 0 && (!s.bin || !s.bin.trim()))) {
                            unassignedItems.push(`${itemLabel} (Batch ${bt.batch_no})`);
                          }
                        } else if (!bt.bin || !bt.bin.trim()) {
                          unassignedItems.push(`${itemLabel} (Batch ${bt.batch_no})`);
                        }
                      }
                    });
                  } else {
                    if (!isWarehouseBinRequired(targetWh, lineConfKey)) return;
                    const st = lineState(line);
                    if (st.accepted > 0) {
                      if (line.bin_splits && line.bin_splits.length > 1) {
                        if (line.bin_splits.some(s => (+s.qty || 0) > 0 && (!s.bin || !s.bin.trim()))) {
                          unassignedItems.push(itemLabel);
                        }
                      } else if (!line.bin || !line.bin.trim()) {
                        unassignedItems.push(itemLabel);
                      }
                    }
                  }
                });

                if (unassignedItems.length > 0) {
                  return toast(`Cannot generate inward — Storage Bin is mandatory! Unassigned: ${unassignedItems.slice(0, 2).join(', ')}`);
                }

                setIsSubmitting(true);
                const payload = {
                  decision: "ACCEPT",
                  by: C.decision?.by || "System",
                  reason: C.decision?.reason || "Auto-approved",
                  inwardDetailsJson: JSON.stringify(C)
                };

                fetch(`/api/employee/material-inward/${gateEntryId}/verify`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify(payload)
                })
                  .then(res => res.json())
                  .then(data => {
                    const units = allLines().reduce((a, { line }) => a + lineState(line).accepted, 0);
                    updateC(c => { c.inward = { grn_no: data.grnNumber || ("GRN-" + c.gate_entry_no.replace(/^GE-/, "")), at: now(), units }; });
                    toast("Inward completed & uploaded successfully");
                  })
                  .catch(err => {
                    console.error("Failed to submit verification", err);
                    toast("Could not reach the server — nothing was recorded. Try again.");
                  })
                  .finally(() => {
                    setIsSubmitting(false);
                  });
              }}>
                {isSubmitting ? "Processing..." : (C.inward ? "Inward raised" : `Start inward`)}
              </button>
            </div>
          </div>
        </div>
      )}

      {C.stage === "outcome" && C.decision?.action === "reject" && (
        <div className="miv-card">
          <header><h2>Step 5 — Return to vendor</h2><span className="miv-chip red">Rejected</span></header>
          <div className="miv-card-body">
            <div className="miv-danger"><b>Approval refused</b> by {C.decision.by} — {C.decision.reason}. Hold stands. Nothing enters the warehouse.</div>
            {C.rtv && <div className="miv-warnbox" style={{ marginTop: "14px" }}><b>Return raised.</b> {C.rtv.rtv_no} — {C.rtv.boxes} boxes on vehicle {C.rtv.vehicle}.</div>}
            <div className="miv-foot">
              <button className="miv-pb warn big" disabled={isSubmitting || !!C.rtv} onClick={() => {
                if (isSubmitting || C.rtv) return;
                setIsSubmitting(true);
                const payload = {
                  decision: "REJECT",
                  by: C.decision?.by || "System",
                  reason: C.decision?.reason || "Auto-approved",
                  inwardDetailsJson: JSON.stringify(C)
                };

                fetch(`/api/employee/material-inward/${gateEntryId}/verify`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify(payload)
                })
                  .then(res => res.json())
                  .then(data => {
                    updateC(c => { c.rtv = { rtv_no: data.rtvNumber || ("RTV-" + c.gate_entry_no.replace(/^GE-/, "")), at: now(), boxes: c.boxes.length, vehicle: c.vehicle_no }; });
                    toast("Return to vendor raised.");
                  })
                  .catch(err => {
                    console.error("Failed to submit rejection", err);
                    toast("Could not reach the server — nothing was recorded. Try again.");
                  })
                  .finally(() => {
                    setIsSubmitting(false);
                  });
              }}>
                {isSubmitting ? "Processing..." : (C.rtv ? "Return raised" : `Raise return — ${C.boxes.length} boxes`)}
              </button>
            </div>
          </div>
        </div>
      )}

      {toastMessage && <div className="miv-toast">{toastMessage}</div>}
      {dialogContent && (
        <div className="miv-dlg" ref={dialogRef}>
          <div className="miv-dlg-in">
            <header><h2>{dialogContent.title}</h2></header>
            <div className="miv-body">{dialogContent.body}</div>
            <footer>
              {dialogContent.buttons.map((b, i) => (
                <button key={i} className={`miv-pb ${b.cls || ""}`} onClick={b.onClick}>{b.label}</button>
              ))}
            </footer>
          </div>
        </div>
      )}
      <QrScannerModal
        isOpen={isQrModalOpen}
        onClose={() => setIsQrModalOpen(false)}
        onScan={handleQrScan}
        title="Scan Package / Box QR Code"
        defaultSampleQr={selBox ? `SSCC:0019482100${selBox.replace('BOX-', '')}|PKG:${selBox.replace('BOX-0', '')}|LINES:2` : "SSCC:001948210001|PKG:1|LINES:2"}
      />
    </div>
  );
}
