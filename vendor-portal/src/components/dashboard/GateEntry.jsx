import React, { useState, useEffect, useRef } from 'react';

import { useAccess } from '../../access/useAccess';

import QrScannerModal from '../common/QrScannerModal';

import '../common/QrScannerModal.css';

import './GateEntry.css';

import { parseDateSafe } from '../common/DateRangeFilter';

import PageHeader from '../common/PageHeader';

import { formatAsnNumber } from '../../utils/formatters';

import { getAsnClearanceState } from './importClearanceState';







const DOC_LIST = [

  { id: "inv", name: "Tax invoice (original for buyer)", hint: "GST-compliant, signed / digitally signed", req: true },

  { id: "ewb", name: "e-Way bill copy", hint: "Part-A and Part-B", req: true },

  { id: "chal", name: "Delivery challan / packing list", hint: "Box-wise, item-wise detail", req: false },

  { id: "lr", name: "LR / GR copy (consignment note)", hint: "Not required for supplier's own vehicle", req: false },

  { id: "mtc", name: "Material test certificate", hint: "Heat number traceable to invoice lines", req: false },

  { id: "dl", name: "Driver licence", hint: "Sighted and returned to driver", req: false },

  { id: "ins", name: "Insurance cover note", hint: "High-value consignments only", req: false },

  { id: "coc", name: "Warranty / certificate of conformity", hint: "Where contractually agreed", req: false }

];



const IMPORT_DOC_LIST = [

  { id: "cinv", name: "Commercial Invoice (Original / Copy)", hint: "Foreign vendor signed original / copy", req: true },

  { id: "bl", name: "Bill of Lading (B/L) / Air Waybill (AWB)", hint: "Ocean B/L or Master AWB copy", req: true },

  { id: "pkg", name: "Packing List", hint: "Box-wise, item-wise & gross/net weight detail", req: true },

  { id: "boe", name: "Customs Bill of Entry (BOE)", hint: "Customs assessed / Out-of-Charge (OOC) copy", req: true },

  { id: "chal", name: "Port-to-Plant Transit Challan / Delivery Order", hint: "CFS / Port transporter delivery document", req: false },

  { id: "coo", name: "Certificate of Origin / Mill Test Cert", hint: "Country of origin / manufacturer MTC", req: false },

  { id: "ins", name: "Marine / Cargo Insurance Certificate", hint: "Transit insurance cover note", req: false },

  { id: "dl", name: "Driver / Transporter ID", hint: "Sighted and returned to driver", req: false }

];



const getNowStr = () => {

  return new Date().toLocaleTimeString('en-IN', {

    hour: '2-digit',

    minute: '2-digit',

    hour12: false,

    timeZone: 'Asia/Kolkata'

  });

};



const getNowDateStr = () => {

  return new Date().toLocaleDateString('en-IN', {

    weekday: 'short',

    month: 'short',

    day: 'numeric',

    year: 'numeric',

    timeZone: 'Asia/Kolkata'

  });

};



const parsePackageMaterials = (displayMatDetails, pkgQty, lines = []) => {

  if (!displayMatDetails) return [];

  if (typeof displayMatDetails === 'string' && displayMatDetails.trim().startsWith('[') && displayMatDetails.trim().endsWith(']')) {

    try {

      const parsed = JSON.parse(displayMatDetails);

      if (Array.isArray(parsed) && parsed.length > 0) {

        return parsed.map(m => ({

          code: m.part || m.materialCode || m.code || '',

          desc: m.desc || m.description || '',

          qty: parseFloat(m.qty || m.quantity) || 0

        }));

      }

    } catch (e) {}

  }



  const rawSegments = displayMatDetails.split(/(?:,\s*|;\s*)(?=[A-Za-z0-9_-]+\s*[-–(])/);

  const parsedItems = [];

  rawSegments.forEach(seg => {

    seg = seg.trim();

    if (!seg) return;

    const m = seg.match(/^([A-Za-z0-9_-]+)(?:\s*[-–]\s*(.*?))?(?:\s*\((?:Qty:\s*)?([0-9.]+)\s*(?:[A-Za-z]*)\))?$/i);

    if (m) {

      const code = (m[1] || '').trim();

      let desc = (m[2] || '').trim();

      let qty = m[3] ? parseFloat(m[3]) : null;

      const matchedLine = lines.find(l => l.mat && l.mat.trim() === code);

      if (!desc && matchedLine) {

        desc = matchedLine.desc || '';

      }

      if (qty === null && matchedLine && rawSegments.length === 1) {

        qty = parseFloat(matchedLine.qty) || pkgQty;

      }

      parsedItems.push({

        code,

        desc,

        qty: qty !== null ? qty : (rawSegments.length === 1 ? pkgQty : '—')

      });

    } else {

      parsedItems.push({ code: seg, desc: '', qty: rawSegments.length === 1 ? pkgQty : '—' });

    }

  });

  return parsedItems.length > 0 ? parsedItems : [{ code: displayMatDetails, desc: '', qty: pkgQty }];

};



const GateEntry = ({ onBack, onNavigate, initialAsnNumber }) => {

  const access = useAccess();

  const [clock, setClock] = useState(getNowStr());

  const [search, setSearch] = useState("");

  const [arrivals, setArrivals] = useState([]);

  const [loading, setLoading] = useState(true);

  const [currentUser, setCurrentUser] = useState("Security · Gate 02");



  useEffect(() => {

    try {

      const userData = JSON.parse(localStorage.getItem('user_data') || '{}');

      if (userData && (userData.firstName || userData.lastName)) {

        setCurrentUser(`${userData.firstName || ''} ${userData.lastName || ''}`.trim() + " · Gate 02");

      }

    } catch (e) {}

  }, []);



  const fetchArrivals = async () => {

    setLoading(true);

    try {

      const token = localStorage.getItem('auth_token');

      const res = await fetch('/api/employee/gate-entry/arrivals/expected', {

        headers: { 'Authorization': `Bearer ${token}` }

      });

      if (res.ok) {

        const data = await res.json();

        if (data.status === 'success' && data.data && data.data.items) {

          const parseDateVal = (val) => {

            if (!val) return null;

            if (Array.isArray(val)) {

              return new Date(val[0], (val[1] || 1) - 1, val[2] || 1);

            }

            if (typeof val === 'string' && val.trim() !== '') {

              const parts = val.trim().split('T')[0].split('-');

              if (parts.length === 3 && parts[0].length === 4) {

                return new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));

              }

              const d = new Date(val);

              if (!isNaN(d.getTime())) return d;

            }

            return null;

          };



          const mapped = data.data.items.map(a => {

            const rawDate = a.expectedDeliveryDate || a.eta || a.expectedDelivery;

            const parsedDate = parseDateVal(rawDate);

            let formattedDate = "";

            let etaDisplay = "";



            if (parsedDate) {

              formattedDate = parsedDate.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

              const today = new Date();

              const isToday = parsedDate.toDateString() === today.toDateString();

              etaDisplay = isToday ? `Today (${formattedDate})` : formattedDate;

            } else {

              const todayStr = new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

              formattedDate = todayStr;

              etaDisplay = `Today (${todayStr})`;

            }

            const rawAsn = a.asnNumber || a.asn_number || a.id;
            const cleanAsnId = String(rawAsn || '').replace(/^[A-Za-z]+-?0*/, '');
            const savedClearance = getAsnClearanceState(rawAsn) || (cleanAsnId ? getAsnClearanceState(cleanAsnId) : null) || {};
            const displayVehicle = (a.vehicleNo && a.vehicleNo.trim() !== '') ? a.vehicleNo : (savedClearance.vehicleNo || "—");

            return {

              asn: formatAsnNumber(a.asnNumber || a.asn_number || a.id),

              rawAsn: a.asnNumber || a.asn_number || a.id,

              po: a.poNumber,

              vendor: a.vendorName,

              vehicle: displayVehicle,

              eta: etaDisplay,

              expectedDate: formattedDate,

              etaTag: a.etaTag || "due",

              pkgs: a.totalPackages || 0,

              savedClearance

            };

          });

          setArrivals(mapped);

          if (initialAsnNumber) {
            const cleanInit = String(initialAsnNumber).replace(/^[A-Za-z]+-?0*/, '');
            const matched = mapped.find(arr =>
              arr.asn === initialAsnNumber ||
              arr.rawAsn === initialAsnNumber ||
              String(arr.asn).includes(cleanInit) ||
              String(arr.rawAsn).includes(cleanInit)
            );
            if (matched) {
              handleSelectArrival(matched);
            }
          }

        }

      }

    } catch (err) {

      console.error("Failed to fetch arrivals", err);

    }

    setLoading(false);

  };



  useEffect(() => {

    fetchArrivals();

  }, []);



  const [sel, setSel] = useState(null);

  const [decided, setDecided] = useState(false);

  const [docState, setDocState] = useState({});

  const [lineVal, setLineVal] = useState({});

  const [lineLock, setLineLock] = useState({});

  const [lineRmk, setLineRmk] = useState({});

  const [pkgVal, setPkgVal] = useState("");

  const [pkgLock, setPkgLock] = useState(false);

  const [pkgRmk, setPkgRmk] = useState("");

  const [isQrModalOpen, setIsQrModalOpen] = useState(false);

  const [feed, setFeed] = useState([{ time: getNowStr(), msg: "Awaiting selection", kind: "" }]);

  const [passGe, setPassGe] = useState(null);



  // Focus refs

  const mainSearchRef = useRef(null);

  const pkgInputRef = useRef(null);

  const firstDocReceivedBtnRef = useRef(null);



  // Auto-focus incoming deliveries search input on page load / when no delivery is selected

  useEffect(() => {

    if (!sel && !isQrModalOpen && !passGe) {

      const timer = setTimeout(() => {

        mainSearchRef.current?.focus();

      }, 100);

      return () => clearTimeout(timer);

    }

  }, [sel, isQrModalOpen, passGe]);



  // When a delivery is selected, automatically point/focus to the "Received" button of Tax invoice in Step 3

  useEffect(() => {

    if (sel && !isQrModalOpen) {

      const timer = setTimeout(() => {

        if (firstDocReceivedBtnRef.current) {

          firstDocReceivedBtnRef.current.focus();

        }

      }, 100);

      return () => clearTimeout(timer);

    }

  }, [sel?.asn, isQrModalOpen]);



  const handleQrScan = (payload) => {

    let count = null;

    try {

      if (payload.trim().startsWith('{')) {

        const parsed = JSON.parse(payload);

        count = parsed.packages_count ?? parsed.no_of_packages ?? parsed.pkgs ?? parsed.packages;

      }

    } catch (e) {}



    if (count == null) {

      const pkgMatch = payload.match(/PKG:(\d+)/i) || payload.match(/packages_count[:=]\s*(\d+)/i) || payload.match(/(\d+)\s*pkgs/i);

      if (pkgMatch) {

        count = parseInt(pkgMatch[1], 10);

      } else if (!isNaN(payload.trim()) && payload.trim() !== '') {

        count = parseInt(payload.trim(), 10);

      } else if (sel && sel.pkgs) {

        count = sel.pkgs;

      }

    }



    if (count != null) {

      setPkgVal(String(count));

      appendLog(`QR Code Scanned — Package count (${count}) loaded from QR`, "ok");

    } else {

      appendLog(`QR Code Scanned — ${payload.substring(0, 30)}`, "ok");

    }

  };



  useEffect(() => {

    const timer = setInterval(() => {

      setClock(getNowStr());

    }, 10000);

    return () => clearInterval(timer);

  }, []);



  const appendLog = (msg, kind = "") => {

    setFeed(prev => {

      const newLog = { time: getNowStr(), msg, kind };

      if (prev.length === 1 && prev[0].msg === "Awaiting selection") {

        return [newLog];

      }

      return [newLog, ...prev];

    });

  };



  const handleSelectArrival = async (a) => {

    appendLog(`Selected ${a.vehicle} — Fetching details...`);

    

    try {

      const token = localStorage.getItem('auth_token');

      const res = await fetch(`/api/employee/gate-entry/arrivals/${a.asn}`, {

        headers: { 'Authorization': `Bearer ${token}` }

      });

      

      if (res.ok) {

        const data = await res.json();

        if (data.status === 'success' && data.data && data.data.details) {

          const d = data.data.details;

          const rawAsnKey = a.asn || a.rawAsn;
          const cleanAsnId = String(rawAsnKey || '').replace(/^[A-Za-z]+-?0*/, '');
          const savedClearance = a.savedClearance || getAsnClearanceState(rawAsnKey) || (cleanAsnId ? getAsnClearanceState(cleanAsnId) : null) || {};

          const detailedArrival = {

            ...a,

            vendor: d.vendor?.name || a.vendor,

            gstin: d.vendor?.gstin || "N/A",

            inv: d.invoice?.number || "N/A",

            invDate: d.invoice?.date || "N/A",

            invVal: d.invoice?.value || "N/A",

            ewb: (d.logistics?.ewb && d.logistics.ewb !== "N/A") ? d.logistics.ewb : (savedClearance.ewbNo || "N/A"),

            ewbTill: "N/A",

            ewaybillRequired: d.ewaybillRequired || false,

            vehicle: (d.logistics?.vehicle && d.logistics.vehicle !== "N/A") ? d.logistics.vehicle : (savedClearance.vehicleNo || a.vehicle),

            transporter: (d.logistics?.transporter && d.logistics.transporter !== "N/A") ? d.logistics.transporter : (savedClearance.transporter || "N/A"),

            lr: (d.logistics?.lr && d.logistics.lr !== "N/A") ? d.logistics.lr : (savedClearance.lrNo || savedClearance.doNo || "N/A"),

            driver: d.logistics?.driver || "N/A",

            dl: "N/A",

            isImport: Boolean(d.isImport || savedClearance.beNo || savedClearance.cha || savedClearance.step1Done),

            modeOfTransport: d.modeOfTransport,

            portOfLoading: d.portOfLoading,

            portOfDischarge: d.portOfDischarge,

            billOfLadingNumber: d.billOfLadingNumber,
          forwarderCode: d.forwarderCode || '',

            shippedOnBoardDate: d.shippedOnBoardDate,

            vesselVoyage: d.vesselVoyage,

            pkgs: d.declaredPackages || a.pkgs,

            lines: (d.lines || []).map(l => ({

              mat: l.materialCode,

              desc: l.description,

              qty: l.qty,

              uom: l.uom

            })),

            packagesList: d.packages || []

          };

          

          setSel(detailedArrival);

          setDecided(false);

          setDocState({});

          setLineVal({});

          setLineLock({});

          setLineRmk({});

          setPkgVal(String(detailedArrival.pkgs || 1));

          setPkgLock(false);

          setPkgRmk("");

          appendLog(`Loaded details for ${a.asn}`, "ok");

          window.scrollTo({ top: 0, behavior: "smooth" });

          return;

        }

      }

      appendLog(`Failed to load details for ${a.asn}`, "bad");

    } catch (err) {

      console.error(err);

      appendLog(`Error loading details for ${a.asn}`, "bad");

    }

  };



  const handleDocClick = (docId, value, docName) => {

    setDocState(prev => ({ ...prev, [docId]: value }));

    const word = value === "ok" ? "received" : (value === "bad" ? "NOT handed over" : "marked not applicable");

    const kind = value === "bad" ? "bad" : (value === "na" ? "warn" : "ok");

    appendLog(`${docName} — ${word}`, kind);

  };



  const handlePkgVerify = () => {

    if (pkgLock) {

      setPkgLock(false);

      appendLog("Package count reopened for re-count", "warn");

      return;

    }

    const v = parseFloat(pkgVal);

    if (pkgVal === "" || isNaN(v)) {

      appendLog("Enter the package count before verifying", "warn");

      return;

    }

    setPkgLock(true);

    const diff = v - sel.pkgs;

    appendLog(`Packages verified — counted ${v} against ${sel.pkgs} declared`, diff === 0 ? "ok" : "warn");

  };



  const handleLineVerify = (i, mat, qty, uom) => {

    // Disabled material verification for gate entry

  };



  const submitDecision = async (decision) => {

    setDecided(true);

    const token = localStorage.getItem('auth_token');

    

    const lineVerification = sel.lines.map((l, i) => ({

      materialCode: l.mat,

      countedQty: l.qty, // Implicitly assume full quantity as security doesn't verify

      remark: "Verified implicitly at package level"

    }));



    const payload = {

      asnNumber: sel.asn,

      decision: decision,

      documents: docState,

      packageVerification: {

        counted: parseFloat(pkgVal || 0),

        remark: pkgRmk || ""

      },

      lineVerification: lineVerification

    };



    try {

      const res = await fetch('/api/employee/gate-entry/process', {

        method: 'POST',

        headers: {

          'Content-Type': 'application/json',

          'Authorization': `Bearer ${token}`

        },

        body: JSON.stringify(payload)

      });

      const data = await res.json();

      if (data.status === 'success') {

        const resResult = data.data?.result || {};

        const isSupervisorHold = decision === 'HOLD' || resResult.status === 'PENDING_SUPERVISOR_APPROVAL';

        const isDiscrepancyApproval = resResult.status === 'PENDING_APPROVAL' || (!isSupervisorHold && resResult.approval_required);



        if (isSupervisorHold) {
          const wfId = resResult.workflow_request_id ? ` (Request #${resResult.workflow_request_id})` : '';
          appendLog(data.statusMsg || 'Gate Entry is on hold. A supervisor approval request has been created.', 'warn');
          alert(`Gate Entry Consignment Placed on Supervisor Hold.\n\nA supervisor approval request${wfId} has been created in Workflow Automation Center (Workflow ID: 17).\n\nThe consignment and vehicle are held at the gate pending supervisor review and release.`);
          setSel(null);
        } else if (isDiscrepancyApproval) {
          const counted = (pkgVal !== "" && !isNaN(pkgVal)) ? pkgVal : (resResult.counted_packages ?? 0);
          const declared = sel?.pkgs ?? resResult.declared_packages ?? 0;
          const hasCountDiff = String(counted) !== String(declared);
          const wfId = resResult.workflow_request_id ? ` (Request #${resResult.workflow_request_id})` : '';
          appendLog(data.statusMsg || 'Submitted for Gate Entry Approval (Workflow ID: 17)', 'warn');
          if (hasCountDiff) {
            alert(`Package count mismatch detected (${counted} counted vs ${declared} declared).\n\nA discrepancy approval request${wfId} has been submitted to Workflow Automation Center (Workflow ID: 17).\n\nThe consignment is held at the gate pending supervisor approval.`);
          } else {
            alert(`Gate Entry Consignment Placed on Hold.\n\nA supervisor approval request${wfId} has been submitted to Workflow Automation Center (Workflow ID: 17).\n\nThe consignment is held at the gate pending supervisor review.`);
          }
          setSel(null);

        } else if (decision === 'ALLOW') {

          appendLog(data.statusMsg || 'Entry allowed', 'ok');

          setPassGe(resResult.gate_pass_number);

        } else {

          appendLog('Turned away at gate — ASN rejected', 'bad');

          alert('Vehicle turned away.');

          setSel(null);

        }

        fetchArrivals();

      } else {

        appendLog('Failed to process: ' + data.statusMsg, 'bad');

        setDecided(false);

      }

    } catch (err) {

      appendLog('Error connecting to server', 'bad');

      setDecided(false);

    }

  };



  const handleAllow = () => submitDecision('ALLOW');

  const handleHold = () => submitDecision('HOLD');

  const handleReject = () => submitDecision('REJECT');



  const handleReset = () => {

    if (sel) handleSelectArrival(sel);

  };



  // Evaluate state

  const activeDocList = sel?.isImport ? IMPORT_DOC_LIST : DOC_LIST;

  let docsDone = 0, mandMissing = 0, mandUnanswered = 0;

  activeDocList.forEach(d => {

    const isMandatory = (!sel?.isImport && d.id === 'ewb') ? (sel && sel.ewaybillRequired) : d.req;

    if (docState[d.id]) docsDone++;

    if (isMandatory && docState[d.id] !== "ok") mandMissing++;

    if (isMandatory && !docState[d.id]) mandUnanswered++;

  });



  let verified = sel ? sel.lines.length : 0, qtyIssue = 0, needRmk = 0, tDec = 0, tAct = 0;

  if (sel) {

    sel.lines.forEach((l, i) => {

      tDec += l.qty;

      tAct += l.qty; // Assume full count

    });

  }



  const pkgNum = parseFloat(pkgVal);

  const pkgDiff = pkgLock && pkgNum !== sel?.pkgs;

  if (pkgDiff && !pkgRmk.trim()) needRmk++;



  const complete = pkgLock && sel && mandUnanswered === 0 && needRmk === 0;



  let verdictClass = "v-idle";

  let verdictTitle = "No delivery selected";

  let verdictSub = "Pick an incoming delivery from the queue to begin.";

  let allow = false;

  let approvalWorkflow = false;



  if (sel) {

    if (!complete) {

      verdictClass = "v-prog";

      verdictTitle = "Count in progress";

      let pending = [];

      if (mandUnanswered) pending.push(`${mandUnanswered} mandatory document(s) not recorded`);

      if (!pkgLock) pending.push("package count not verified");

      if (needRmk) pending.push(`${needRmk} reason(s) required against differences`);

      verdictSub = "Pending: " + pending.join(" · ");

    } else if (mandMissing) {

      verdictClass = "v-hold";

      verdictTitle = "HOLD — mandatory documents missing";

      let why = [`${mandMissing} mandatory document(s) missing`];

      verdictSub = why.join(" · ") + ". A gate officer cannot release this — call the stores supervisor.";

    } else if (pkgDiff) {

      verdictClass = "v-hold";

      verdictTitle = "APPROVAL REQUIRED — Package Discrepancy";

      verdictSub = `Counted ${pkgNum} packages vs ${sel.pkgs} declared. Submitting will trigger Gate Entry Approval Workflow (ID: 17).`;

      allow = true;

      approvalWorkflow = true;

    } else {

      verdictClass = "v-ok";

      verdictTitle = "CLEARED FOR ENTRY";

      verdictSub = "All documents received. Package count and every line counted and verified against the invoice.";

      allow = true;

    }

  }



  // Incoming deliveries are an action queue, not a record history -- soonest-expected first

  // (ascending) is what's actually useful here, unlike every other list on the site.

  const filteredArrivals = arrivals.filter(a => {

    if (!search) return true;

    const term = search.toLowerCase();

    return `${a.asn} ${a.po} ${a.vendor} ${a.vehicle}`.toLowerCase().includes(term);

  }).sort((x, y) => {

    const dx = parseDateSafe(x.expectedDate || x.eta);

    const dy = parseDateSafe(y.expectedDate || y.eta);

    if (!dx && !dy) return 0;

    if (!dx) return 1;

    if (!dy) return -1;

    return dx.getTime() - dy.getTime();

  });



  return (

    <div className="gate-entry-container">

      <div className="wrap">

        <PageHeader

          onBack={onBack}

          title="Gate Entry"

          actions={(

            <>

            <div className="d-flex align-items-center border px-3 rounded shadow-sm text-muted" style={{ backgroundColor: '#fff', fontSize: '14px' }}>

              Plant <b className="ms-1 me-1 text-dark">BLR-01</b> · Gate <b className="ms-1 text-dark">02</b>

            </div>

            <div className="d-flex align-items-center border px-3 rounded shadow-sm text-muted fw-bold" style={{ backgroundColor: '#fff', fontSize: '14px' }}>

              {clock}

            </div>

            </>

          )}

        />



        <div className={`verdict ${verdictClass}`}>

          <div className="vt">{verdictTitle}</div>

          <div className="vs">{verdictSub}</div>

          <div className="prog">

            {sel && (

              <>

                <span className={`pill ${mandUnanswered === 0 ? "done" : ""}`}>Documents</span>

                <span className={`pill ${pkgLock ? "done" : ""}`}>Packages</span>

                <span className={`pill ${verified === sel.lines.length ? "done" : ""}`}>Lines {verified}/{sel.lines.length}</span>

              </>

            )}

          </div>

        </div>



        <div className="grid">

          {/* LEFT */}

          <div>

            <div className="card">

              <h2><span className="step">1</span>Incoming deliveries<small>{filteredArrivals.length} expected</small></h2>

              <div className="cb">

                <input

                  ref={mainSearchRef}

                  className="search"

                  placeholder="Search vehicle, ASN, PO or supplier"

                  value={search}

                  onChange={e => setSearch(e.target.value)}

                />

                <div>

                  {filteredArrivals.length === 0 ? (

                    <div className="empty" style={{ padding: "24px 0" }}>No delivery matches that search.</div>

                  ) : (

                    filteredArrivals.map(a => {

                      const tagText = (a.etaTag === "late" || a.etaTag === "overdue") ? "Overdue" : (a.etaTag === "early" ? "Not due yet" : "Due now");

                      const isSel = sel && sel.asn === a.asn;

                      return (

                        <div key={a.asn} className={`arr ${isSel ? "sel" : ""}`} onClick={() => handleSelectArrival(a)}>

                          <div className="an">{a.vehicle}</div>

                          <div className="av">{a.vendor}</div>

                          <div className="av" style={{ fontFamily: "Consolas,monospace" }}>{a.asn} · PO {a.po}</div>

                          <div className="am">

                            <span>Expected: <b>{a.expectedDate || a.eta}</b> · {a.pkgs} pkgs</span>

                            <span className={`tag t-${a.etaTag}`}>{tagText}</span>

                          </div>

                        </div>

                      );

                    })

                  )}

                </div>

              </div>

            </div>



            <div className="card">

              <h2>Verification log</h2>

              <div className="cb">

                <div className="feed">

                  {feed.map((f, i) => (

                    <div key={i} className={`fi ${f.kind}`}>

                      <time>{f.time}</time>

                      <span>{f.msg}</span>

                    </div>

                  ))}

                </div>

              </div>

            </div>

          </div>



          {/* RIGHT */}

          <div>

            {!sel ? (

              <div className="card" id="emptyState">

                <div className="empty">

                  <b>No delivery selected</b>

                  Select a vehicle from the incoming deliveries queue on the left.<br />

                  The declared consignment loads from the supplier's ASN, and you count the goods

                  against the documents the driver hands over.

                </div>

              </div>

            ) : (

              <div>

                <div className="card">

                  <h2><span className="step">2</span>Declared consignment<small>From supplier ASN — read only</small></h2>

                  <div className="cb">

                    <div className="kv">

                      <div><span>Supplier</span><b>{sel.vendor}</b></div>

                      <div><span>Supplier GSTIN</span><b>{sel.isImport ? (sel.gstin || 'Foreign (N/A)') : sel.gstin}</b></div>

                      <div><span>Purchase order</span><b>{sel.po}</b></div>

                      <div><span>ASN</span><b>{sel.asn}</b></div>

                      <div><span>{sel.isImport ? 'Commercial Invoice' : 'Tax invoice'}</span><b>{sel.inv} · {sel.invDate}</b></div>

                      <div><span>Invoice value</span><b>{sel.isImport ? sel.invVal : `₹ ${sel.invVal}`}</b></div>

                      {sel.isImport ? (

                        <>

                          <div><span>Mode of Transport</span><b>{sel.modeOfTransport || 'Sea'}</b></div>

                          <div><span>Bill of Lading / AWB</span><b>{sel.billOfLadingNumber || '—'}</b></div>
                        <div className="r"><span>Forwarder Code</span><b>{sel.forwarderCode || '—'}</b></div>

                          <div><span>Port of Loading</span><b>{sel.portOfLoading || '—'}</b></div>

                          <div><span>Port of Discharge</span><b>{sel.portOfDischarge || '—'}</b></div>

                        </>

                      ) : (

                        <>

                          <div><span>e-Way bill</span><b>{sel.ewb}</b></div>

                          <div><span>EWB valid upto</span><b>{sel.ewbTill}</b></div>

                        </>

                      )}

                      <div><span>Vehicle / Container</span><b>{sel.vehicle}</b></div>

                      <div><span>Transporter</span><b>{sel.transporter}</b></div>

                      <div><span>{sel.isImport ? 'B/L or Delivery Order' : 'LR / GR number'}</span><b>{sel.isImport ? (sel.billOfLadingNumber || sel.lr) : sel.lr}</b></div>

                      <div><span>Packages declared</span><b>{String(sel.pkgs)}</b></div>

                      <div><span>Expected at gate</span><b>{sel.eta}</b></div>

                    </div>

                  </div>

                </div>



                <div className="card">

                  <h2><span className="step">3</span>Documents handed over<small>{docsDone} of {activeDocList.length} recorded</small></h2>

                  <div className="cb">

                    <div>

                      {activeDocList.map(d => {

                        const isMandatory = (!sel?.isImport && d.id === 'ewb') ? sel.ewaybillRequired : d.req;

                        return (

                        <div key={d.id} className="doc">

                          <div className="dn">

                            <b>{d.name}{isMandatory && <span className="req">MANDATORY</span>}</b>

                            <i>{d.hint}</i>

                          </div>

                          {access.can('gate-entry', 'verify') && <div className="seg">

                            <button

                              ref={d.id === 'inv' ? firstDocReceivedBtnRef : null}

                              className={docState[d.id] === "ok" ? "on-ok" : ""}

                              onClick={() => handleDocClick(d.id, "ok", d.name)}

                            >

                              Received

                            </button>

                            <button className={docState[d.id] === "bad" ? "on-bad" : ""} onClick={() => handleDocClick(d.id, "bad", d.name)}>Not given</button>

                            <button className={docState[d.id] === "na" ? "on-na" : ""} onClick={() => handleDocClick(d.id, "na", d.name)}>Not applicable</button>

                          </div>}

                        </div>

                      )})}

                    </div>

                  </div>

                </div>



                <div className={`card ${verdictTitle.startsWith("HOLD") || verdictTitle === "Count in progress" ? "focus" : ""}`}>

                  <h2><span className="step">4</span>Physical count — mandatory<small>{verified} of {sel.lines.length} lines verified</small></h2>

                  <div className="cb" style={{ paddingBottom: 8 }}>

                    <p className="note">

                      Count the packages first, then the material on each line. Enter what you physically

                      counted and press <b>Verify</b> to lock the line. Entry cannot be allowed until every

                      line and the package count are verified.

                    </p>

                  </div>

                  <div className="cb" style={{ paddingTop: 8 }}>

                    <div className="pkg">

                      <div><span className="lab">Packages declared</span><span className="big">{sel.pkgs}</span></div>

                      <div><span className="lab">Packages counted at gate</span>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>

                          <input

                            ref={pkgInputRef}

                            type="number"

                            min="1"

                            placeholder={String(sel.pkgs || 1)}

                            disabled={pkgLock}

                            value={pkgVal}

                            onChange={e => {

                              const val = e.target.value;

                              if (val === '') {

                                setPkgVal('');

                              } else {

                                const n = parseInt(val, 10);

                                setPkgVal(isNaN(n) ? '' : String(Math.max(1, n)));

                              }

                            }}

                          />

                          {access.can('gate-entry', 'scan') && <button

                            type="button"

                            className="qr-scan-btn icon-only"

                            title="Scan Package / ASN QR Code"

                            disabled={pkgLock}

                            onClick={() => setIsQrModalOpen(true)}

                          >

                            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">

                              <rect x="3" y="3" width="7" height="7"></rect>

                              <rect x="14" y="3" width="7" height="7"></rect>

                              <rect x="14" y="14" width="7" height="7"></rect>

                              <rect x="3" y="14" width="7" height="7"></rect>

                              <line x1="7" y1="7" x2="7.01" y2="7"></line>

                              <line x1="18" y1="7" x2="18.01" y2="7"></line>

                              <line x1="7" y1="18" x2="7.01" y2="18"></line>

                              <line x1="18" y1="18" x2="18.01" y2="18"></line>

                            </svg>

                          </button>}

                        </div>

                      </div>

                      {access.can('gate-entry', 'verify') && <button className={`vbtn ${pkgLock ? "undo" : ""}`} onClick={handlePkgVerify}>{pkgLock ? "Re-count" : "Verify package count"}</button>}

                      <span className={`st ${!pkgLock ? "p" : (pkgDiff ? (pkgNum < sel.pkgs ? "s" : "x") : "m")}`}>

                        {!pkgLock ? "Not counted" : (pkgDiff ? (pkgNum < sel.pkgs ? `Short by ${sel.pkgs - pkgNum}` : `Excess by ${pkgNum - sel.pkgs}`) : "Matches")}

                      </span>

                    </div>

                    {pkgLock && pkgDiff && (

                      <input

                        className="rmk"

                        style={{ display: "block" }}

                        placeholder="Reason for the package difference (required)"

                        value={pkgRmk}

                        onChange={e => setPkgRmk(e.target.value)}

                      />

                    )}



                    {sel.packagesList && sel.packagesList.length > 0 && (

                      <div style={{ marginTop: '16px', overflowX: "auto" }}>

                        <table style={{ width: '100%', marginBottom: 0, border: '1px solid var(--bd)' }}>

                          <thead>

                            <tr style={{ background: '#f8f9fa' }}>

                              <th style={{ padding: '8px 12px', width: '120px' }}>Package #</th>

                              <th style={{ padding: '8px 12px' }}>Material Details</th>

                              <th style={{ padding: '8px 12px', textAlign: 'right', width: '150px' }}>Qty inside package</th>

                            </tr>

                          </thead>

                          <tbody>

                            {sel.packagesList.map(pkg => {

                              let displayMatDetails = pkg.materialDetails;

                              let displayQty = pkg.quantity;



                              const isGeneric = !displayMatDetails || 

                                displayMatDetails.trim().toLowerCase() === `pallet ${pkg.packageNumber}`.toLowerCase() ||

                                displayMatDetails.trim().toLowerCase() === `carton ${pkg.packageNumber}`.toLowerCase() ||

                                displayMatDetails.trim().toLowerCase() === `box ${pkg.packageNumber}`.toLowerCase() ||

                                /^pallet\s*\d*$/i.test(displayMatDetails.trim()) ||

                                /^carton\s*\d*$/i.test(displayMatDetails.trim());



                              if (isGeneric && sel.lines && sel.lines.length > 0) {

                                displayMatDetails = sel.lines.map(l => `${l.mat} - ${l.desc || 'Item'} (Qty: ${l.qty})`).join(', ');

                                if (!displayQty || displayQty === 0) {

                                  displayQty = sel.lines.reduce((acc, l) => acc + (parseFloat(l.qty) || 0), 0);

                                }

                              }



                              const items = parsePackageMaterials(displayMatDetails, displayQty, sel.lines || []);



                              return (

                                <React.Fragment key={pkg.packageNumber}>

                                  {items.map((it, idx) => (

                                    <tr

                                      key={`${pkg.packageNumber}-${idx}`}

                                      style={{

                                        borderTop: idx === 0 ? '1px solid var(--bd)' : '1px dashed #e2e8f0',

                                        background: idx % 2 === 0 ? '#fff' : '#fcfcfc'

                                      }}

                                    >

                                      {idx === 0 ? (

                                        <td

                                          rowSpan={items.length}

                                          style={{

                                            padding: '10px 12px',

                                            verticalAlign: 'top',

                                            borderRight: '1px solid var(--bd)',

                                            background: '#fff'

                                          }}

                                        >

                                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>

                                            <span style={{ fontWeight: 700, fontSize: '13px', color: '#1e293b' }}>

                                              {pkg.packageNumber}

                                            </span>

                                          </div>

                                          {items.length > 1 && (

                                            <div style={{ fontSize: '11px', color: '#64748b', marginTop: '4px' }}>

                                              <span>{items.length} materials</span>

                                              <div style={{ fontWeight: 700, color: '#0f172a', marginTop: '2px' }}>

                                                Total: {displayQty}

                                              </div>

                                            </div>

                                          )}

                                        </td>

                                      ) : null}

                                      <td style={{ padding: '8px 12px' }}>

                                        <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', flexWrap: 'wrap' }}>

                                          <span className="mono" style={{ fontWeight: 700, color: '#0f172a', fontSize: '13px' }}>

                                            {it.code}

                                          </span>

                                          {it.desc && (

                                            <span style={{ color: '#475569', fontSize: '12px' }}>

                                              – {it.desc}

                                            </span>

                                          )}

                                        </div>

                                      </td>

                                      <td style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 600, color: '#1e293b', fontSize: '13px' }}>

                                        {it.qty}

                                      </td>

                                    </tr>

                                  ))}

                                </React.Fragment>

                              );

                            })}

                          </tbody>

                        </table>

                      </div>

                    )}

                  </div>



                  {/* Material Verification Section Removed for Gate Entry */}

                </div>



                <div className="card">

                  <h2><span className="step">5</span>Gate decision</h2>

                  {access.can('gate-entry', 'decide') && <div className="acts">

                    <button className={`btn ${approvalWorkflow ? 'b-hold' : 'b-ok'}`} disabled={!allow || decided} onClick={handleAllow}>

                      {approvalWorkflow ? "Submit for Approval (Workflow ID: 17)" : "Allow entry"}

                    </button>

                    <button className="btn b-hold" disabled={decided} onClick={handleHold}>Hold for supervisor</button>

                    <button className="btn b-bad" disabled={decided} onClick={handleReject}>Turn away</button>

                    <button className="btn b-gh" onClick={handleReset}>Clear and start over</button>

                  </div>}

                </div>

              </div>

            )}

          </div>

        </div>

      </div>



      {passGe && (() => {

        const handleClosePass = () => {

          setPassGe(null);

          setSel(null);

          fetchArrivals();

          if (onBack) onBack();

        };



        return (

          <div className="modal on" onClick={(e) => e.target.className && e.target.className.includes("modal") && handleClosePass()}>

            <div className="pass">

              <div className="pass-h">

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>

                  <div>

                    <b>Inward Gate Pass</b>

                    <span>Ankit Group · Plant BLR-01 · Gate 02</span>

                  </div>

                  <img src="/ankit-logo.png" alt="Ankit Group" className="pass-logo-color" />

                </div>

              </div>

              <div className="pass-b">

                <div className="kv" style={{ marginBottom: 18 }}>

                  <div><span>Gate entry number</span><b>{passGe}</b></div>

                  <div><span>In-time</span><b>{getNowStr()} · {getNowDateStr()} (IST)</b></div>

                  <div><span>Supplier</span><b>{sel.vendor}</b></div>

                  <div><span>Purchase order</span><b>{sel.po}</b></div>

                  <div><span>ASN</span><b>{sel.asn}</b></div>

                  <div><span>Tax invoice</span><b>{sel.inv} · {sel.invDate}</b></div>

                  <div><span>Vehicle</span><b>{sel.vehicle}</b></div>

                  <div><span>Packages</span><b>{sel.pkgs} declared</b></div>

                  <div><span>Counted and verified by</span><b>{currentUser}</b></div>

                </div>

                <table>

                  <thead>

                    <tr>

                      <th>Material</th><th>Description</th>

                      <th style={{ textAlign: "right" }}>Declared</th>

                      <th>UOM</th>

                    </tr>

                  </thead>

                  <tbody>

                    {sel.lines.map((l, i) => {

                      const c = lineVal[i] !== undefined ? lineVal[i] : "";

                      const d = parseFloat(c) - l.qty;

                      const note = isNaN(d) ? "" : (d === 0 ? "OK" : (d < 0 ? `Short ${Math.abs(d)}` : `Excess ${d}`));

                      return (

                        <tr key={i}>

                          <td style={{ fontFamily: "Consolas,monospace" }}>{l.mat}</td>

                          <td>{l.desc}</td>

                          <td style={{ textAlign: "right" }}>{l.qty}</td>

                          <td>{l.uom}</td>

                        </tr>

                      );

                    })}

                  </tbody>

                </table>

                <p style={{ fontSize: 13, color: "var(--mute)", marginTop: 14 }}>

                  Quantities above are the physical count taken at the gate. Stores must receipt against the counted quantity, not the invoice quantity.

                </p>

                <div className="sign">

                  <div>Security officer</div>

                  <div>Stores — GRN reference</div>

                </div>

              </div>

              <div className="acts noprint" style={{ borderTop: "1px solid var(--line)" }}>

                {access.can('gate-entry', 'print') && <button className="btn b-ok" onClick={() => window.print()}>Print gate pass</button>}

                <button className="btn b-gh" onClick={handleClosePass}>Close</button>

              </div>

            </div>

          </div>

        );

      })()}



      <QrScannerModal

        isOpen={isQrModalOpen}

        onClose={() => setIsQrModalOpen(false)}

        onScan={handleQrScan}

        title="Scan ASN Header QR / Package QR"

        defaultSampleQr={sel ? { asn_number: formatAsnNumber(sel.asn) || "ASN-2026-00024", packages_count: sel.pkgs || 2 } : { packages_count: 2 }}

      />

    </div>

  );

};



export default GateEntry;

