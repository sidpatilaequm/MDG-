// Utility for persisting and querying import clearance desk state, cached ASNs, and direct forwarder bypass
const STORAGE_KEY = 'ankit_import_clearance_state_v1';
const ASNS_CACHE_KEY = 'ankit_asns_cache_v1';

/**
 * Normalizes any ASN identifier (e.g. 230, "230", "000230", "ASN-230") to a canonical 6-digit string ("000230").
 */
export function normalizeAsnKey(id) {
  if (id === null || id === undefined || id === '') return '';
  const s = String(id).trim().replace(/^ASN-?/i, '');
  const n = parseInt(s, 10);
  return isNaN(n) ? s : String(n).padStart(6, '0');
}

export function getAllClearanceState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return {};

    // Normalize keys in storage so '230' and '000230' are merged into '000230'
    const normalized = {};
    let needsRewrite = false;
    Object.entries(parsed).forEach(([key, val]) => {
      const canonicalKey = normalizeAsnKey(key);
      if (canonicalKey) {
        if (canonicalKey !== key) needsRewrite = true;
        normalized[canonicalKey] = {
          ...(normalized[canonicalKey] || {}),
          ...(val || {})
        };
      }
    });

    if (needsRewrite) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
      } catch (e) {}
    }

    return normalized;
  } catch (e) {
    return {};
  }
}

export function getAsnClearanceState(asnIdOrNumber) {
  if (!asnIdOrNumber) return null;
  const all = getAllClearanceState();
  const key = normalizeAsnKey(asnIdOrNumber);
  return all[key] || all[String(asnIdOrNumber).trim()] || null;
}

export function saveAsnClearanceState(asnIdOrNumber, patch) {
  if (!asnIdOrNumber) return;
  try {
    const all = getAllClearanceState();
    const key = normalizeAsnKey(asnIdOrNumber);
    const existing = all[key] || {};
    all[key] = { ...existing, ...patch, updatedAt: new Date().toISOString() };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
  } catch (e) {
    console.warn('Failed to save clearance state:', e);
  }
}

/**
 * Checks whether an ASN has been cleared via direct forwarder (bypassing steps 2-5).
 */
export function isDirectForwarderCleared(asnIdOrNumber) {
  if (!asnIdOrNumber) return false;
  const state = getAsnClearanceState(asnIdOrNumber);
  return Boolean(state?.directForwarderCleared);
}

/**
 * Marks an ASN as cleared via direct forwarder.
 */
export function setDirectForwarderCleared(identifiers = [], cleared = true, extra = {}) {
  const ids = Array.isArray(identifiers) ? identifiers : [identifiers];
  const uniqueKeys = Array.from(new Set(ids.map(normalizeAsnKey).filter(Boolean)));
  uniqueKeys.forEach((key) => {
    saveAsnClearanceState(key, {
      directForwarderCleared: cleared,
      clearedAt: new Date().toISOString(),
      ...extra,
    });
  });
}

/**
 * Checks whether an ASN has completed Pre-Clearance (Step 1) WITHOUT direct forwarder bypass.
 * Only such ASNs are eligible to proceed to Import Clearance (Step 2).
 */
export function isPreClearanceCompleted(asnIdOrNumber) {
  if (!asnIdOrNumber) return false;
  const state = getAsnClearanceState(asnIdOrNumber);
  if (!state) return false;
  // If direct forwarder cleared (bypassed with checkbox), it does not enter Step 2
  if (state.directForwarderCleared) return false;
  // Pre-clearance is completed if CHA has been assigned or step1Done / preClearanceDone is true
  return Boolean(state.step1Done || state.preClearanceDone || (state.cha && state.cha !== 'Pending'));
}

/**
 * Marks an ASN as having completed Pre-Clearance (Step 1) with an assigned CHA,
 * clearing any direct forwarder bypass flag so it can proceed to Step 2.
 */
export function setPreClearanceCompleted(identifiers = [], chaData = {}, shipmentSnapshot = null) {
  const ids = Array.isArray(identifiers) ? identifiers : [identifiers];
  const uniqueKeys = Array.from(new Set(ids.map(normalizeAsnKey).filter(Boolean)));
  uniqueKeys.forEach((canonicalId) => {
    saveAsnClearanceState(canonicalId, {
      ...chaData,
      step1Done: true,
      preClearanceDone: true,
      directForwarderCleared: false,
      completedAt: new Date().toISOString(),
      ...(shipmentSnapshot ? { shipmentSnapshot: { ...shipmentSnapshot, id: canonicalId, asnId: shipmentSnapshot.asnId || parseInt(canonicalId, 10) } } : {})
    });
  });
}

/**
 * Reads any cached ASN shipments for instant 0ms rendering across navigation.
 */
export function getCachedAsns() {
  try {
    const raw = sessionStorage.getItem(ASNS_CACHE_KEY) || localStorage.getItem(ASNS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    // Deduplicate by normalized 6-digit key
    const seen = new Set();
    const clean = [];
    parsed.forEach(item => {
      const k = normalizeAsnKey(item.id || item.asnId || item.asnNumber);
      if (k && !seen.has(k)) {
        seen.add(k);
        clean.push({ ...item, id: k, asnId: item.asnId || parseInt(k, 10) });
      }
    });
    return clean.length > 0 ? clean : null;
  } catch (e) {
    return null;
  }
}

/**
 * Caches ASN shipments to session and local storage.
 */
export function setCachedAsns(asns) {
  if (!Array.isArray(asns) || asns.length === 0) return;
  try {
    const seen = new Set();
    const deduped = [];
    asns.forEach(item => {
      const k = normalizeAsnKey(item.id || item.asnId || item.asnNumber);
      if (k && !seen.has(k)) {
        seen.add(k);
        deduped.push({ ...item, id: k, asnId: item.asnId || parseInt(k, 10) });
      }
    });
    const json = JSON.stringify(deduped);
    sessionStorage.setItem(ASNS_CACHE_KEY, json);
    localStorage.setItem(ASNS_CACHE_KEY, json);
  } catch (e) {
    console.warn('Failed to cache ASNs:', e);
  }
}

/**
 * Returns all consignments marked as pre-cleared directly from local clearance state.
 * Guarantees Step 2 can immediately show pre-cleared consignments even before backend fetch finishes.
 */
export function getPreClearedConsignmentsFromState() {
  const all = getAllClearanceState();
  const list = [];
  const seen = new Set();
  Object.entries(all).forEach(([id, state]) => {
    if (state && (state.step1Done || state.preClearanceDone || (state.cha && state.cha !== 'Pending')) && !state.directForwarderCleared) {
      const snap = state.shipmentSnapshot || {};
      const consignmentId = normalizeAsnKey(snap.id || id);
      if (consignmentId && !seen.has(consignmentId)) {
        seen.add(consignmentId);
        list.push({
          ...snap,
          isImport: true,
          id: consignmentId,
          asnId: snap.asnId || parseInt(consignmentId, 10),
          vendorName: (snap.vendorName && snap.vendorName !== 'International Vendor') ? snap.vendorName : (state.vendorName || '—'),
          country: snap.country || 'USA',
          poNo: snap.poNo || state.poNo || '—',
          invoiceNo: snap.invoiceNo || '—',
          transportDoc: snap.transportDoc || (state.billOfLadingNumber ? `B/L ${state.billOfLadingNumber}` : '—'),
          billOfLadingNumber: state.billOfLadingNumber || snap.billOfLadingNumber || '',
          carrier: snap.carrier || 'Ocean Carrier',
          mode: snap.mode || 'Sea',
          portDischarge: snap.portDischarge || 'Chennai Port (INMAA)',
          valueStr: snap.valueStr || '—',
          status: state.status || 'IN_TRANSIT',
          statusBadge: state.statusBadge || 'In Transit',
          lines: Array.isArray(snap.lines) ? snap.lines : [],
          docs: Array.isArray(snap.docs) && snap.docs.length > 0 ? snap.docs : [],
          events: Array.isArray(state.events) ? state.events : (Array.isArray(snap.events) ? snap.events : [
            { at: new Date().toISOString().substring(0, 16).replace('T', ' '), by: 'Import Coordinator', text: `Pre-clearance completed. Assigned CHA: ${state.cha || 'Customs Broker'}.` }
          ]),
          desk: {
            ...(snap.desk || {}),
            ...state
          }
        });
      }
    }
  });
  return list;
}

/**
 * Returns all consignments that have completed clearance (dispatched to plant, direct forwarder cleared, OOC released, or gate entered).
 */
export function getClearedHistoryConsignmentsFromState() {
  const all = getAllClearanceState();
  const list = [];
  const seen = new Set();
  Object.entries(all).forEach(([id, state]) => {
    if (state && (state.dispatchedOn || state.status === 'DISPATCHED' || state.directForwarderCleared || state.status === 'FORWARDER_CLEARED' || state.oocNo || state.gateStatus === 'ALLOWED')) {
      const snap = state.shipmentSnapshot || {};
      const consignmentId = normalizeAsnKey(snap.id || id);
      if (consignmentId && !seen.has(consignmentId)) {
        seen.add(consignmentId);
        list.push({
          ...snap,
          isImport: true,
          id: consignmentId,
          asnId: snap.asnId || parseInt(consignmentId, 10),
          vendorName: (snap.vendorName && snap.vendorName !== 'International Vendor') ? snap.vendorName : (state.vendorName || '—'),
          country: snap.country || 'USA',
          poNo: snap.poNo || state.poNo || '—',
          invoiceNo: snap.invoiceNo || '—',
          transportDoc: snap.transportDoc || (state.billOfLadingNumber ? `B/L ${state.billOfLadingNumber}` : '—'),
          billOfLadingNumber: state.billOfLadingNumber || snap.billOfLadingNumber || '',
          carrier: snap.carrier || 'Ocean Carrier',
          mode: snap.mode || 'Sea',
          portDischarge: snap.portDischarge || 'Chennai Port (INMAA)',
          valueStr: snap.valueStr || '—',
          status: state.status || (state.directForwarderCleared ? 'FORWARDER_CLEARED' : 'DISPATCHED'),
          statusBadge: state.status === 'FORWARDER_CLEARED' ? 'Forwarder Cleared' : (state.dispatchedOn ? 'Dispatched to Plant' : 'Customs Cleared'),
          lines: Array.isArray(snap.lines) ? snap.lines : [],
          docs: Array.isArray(snap.docs) && snap.docs.length > 0 ? snap.docs : [],
          events: Array.isArray(state.events) ? state.events : (Array.isArray(snap.events) ? snap.events : []),
          desk: {
            ...(snap.desk || {}),
            ...state
          }
        });
      }
    }
  });
  return list;
}
