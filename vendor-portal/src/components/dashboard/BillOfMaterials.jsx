import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import * as XLSX from 'xlsx';

export default function BillOfMaterials({ onBack }) {
  // Main records list state
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Extract Modal state
  const [showExtractModal, setShowExtractModal] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  const [extractMode, setExtractMode] = useState('auto');
  const [isExtracting, setIsExtracting] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const fileInputRef = useRef(null);

  // Results Modal / View state
  const [showResultsModal, setShowResultsModal] = useState(false);
  const [activeTab, setActiveTab] = useState('bom'); // 'bom' | 'wires' | 'notes'
  const [v2Result, setV2Result] = useState(null);
  const [lastExtractedFile, setLastExtractedFile] = useState(null);
  const [isRechecking, setIsRechecking] = useState(false);
  const [resultsHeader, setResultsHeader] = useState({
    id: null,
    product: '',
    part_number: '',
    description: '',
    model: '',
    manufacturer: '',
    file_name: '',
  });
  const [extractedItems, setExtractedItems] = useState([]);
  const [wireConnections, setWireConnections] = useState([]);
  const [drawingNotes, setDrawingNotes] = useState([]);
  const [isSaving, setIsSaving] = useState(false);

  // Load BOM records from backend
  const fetchRecords = async (query = '') => {
    try {
      setLoading(true);
      setErrorMsg('');
      const res = await axios.get('/api/bom/records', {
        params: query ? { q: query } : {},
      });
      if (res.data && res.data.status === 'success') {
        setRecords(res.data.data || []);
      }
    } catch (err) {
      console.error('Failed to load BOM records:', err);
      setErrorMsg('Failed to load BOM records from server.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRecords(searchQuery);
  }, []);

  // Handle Search submit / filter
  const handleSearch = (e) => {
    const q = e.target.value;
    setSearchQuery(q);
    fetchRecords(q);
  };

  // Open existing record in Results Modal
  const handleViewRecord = async (record) => {
    try {
      setLoading(true);
      const res = await axios.get(`/api/bom/records/${record.id}`);
      if (res.data && res.data.status === 'success') {
        const d = res.data.data;
        setResultsHeader({
          id: d.id,
          product: d.product,
          part_number: d.part_number,
          description: d.description,
          model: d.model || '',
          manufacturer: d.manufacturer || '',
          file_name: d.file_name,
        });
        setExtractedItems(d.items || []);
        setWireConnections(d.wire_connections || []);
        setDrawingNotes(d.notes || []);
        setV2Result(null);
        setLastExtractedFile(null);
        setActiveTab('bom');
        setShowResultsModal(true);
      }
    } catch (err) {
      console.error('Failed to fetch BOM details:', err);
      setErrorMsg('Failed to load record details.');
    } finally {
      setLoading(false);
    }
  };

  // File drag & drop handlers
  const handleDragOver = (e) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    setIsDragOver(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      setSelectedFile(e.dataTransfer.files[0]);
    }
  };

  const handleFileChange = (e) => {
    if (e.target.files && e.target.files.length > 0) {
      setSelectedFile(e.target.files[0]);
    }
  };

  const flattenV2Items = (items = [], fgCode = '') => {
    const rows = [];
    const walk = (list) => {
      for (const item of list || []) {
        rows.push({
          sl_no: rows.length + 1,
          fg: item.parent_part_number || fgCode || '-',
          product: item.product || '',
          product_desc: item.product_description || '',
          part_number: item.part_number || '-',
          description: item.item_description || item.product || '',
          item_desc: item.item_description || '',
          details: item.confidence_note || item.remarks || (item.level ? `Level ${item.level}` : ''),
          mfg_part_no: item.mfg_part_number || '-',
          manufacturer: item.manufacturer || '',
          website: item.website || '',
          qty: item.quantity ?? 0,
          um: item.uom || 'Nos',
        });
        if (item.children && item.children.length > 0) {
          walk(item.children);
        }
      }
    };
    walk(items);
    return rows;
  };

  const applyV2Result = (data, fileName) => {
    const dd = data.drawing_details || {};
    const fgCode = dd.drawing_number || 'BOM';
    const items = flattenV2Items(data.items || [], fgCode);
    const wires = (data.wiring?.wires || []).map((w, idx) => ({
      wire_no: w.wire_number || String(idx + 1),
      circuit_no: w.wire_number || '',
      size: w.wire_size || (w.iso_mm2 != null ? String(w.iso_mm2) : (w.gauge_awg != null ? `${w.gauge_awg} AWG` : '')),
      color: w.colour_code || w.colour || '',
      from_location: w.from_connection || '',
      from_cavity: w.from_cavity || '',
      to_location: w.to_connection || '',
      to_cavity: w.to_cavity || '',
      wire_type: w.wire_type || data.wiring?.wire_standard || '',
      shield: w.shielded ? 'Yes' : '-',
    }));
    const notes = [
      ...(data.validation_errors || []).map((e) => `[ERROR] ${e}`),
      ...(data.warnings || []).map((w) => `[WARN] ${w}`),
      ...(data.wiring?.wire_summary || []).map(
        (s) => `Wire Summary: ${s.wire_type || ''} ${s.iso_mm2 ?? ''}mm² (${s.colour || s.colour_code || ''}) - ${s.wire_count} wires, ${s.total_length_m} m`
      ),
    ];

    setV2Result(data);
    setResultsHeader({
      id: null,
      product: dd.product_name || dd.drawing_name || 'Extracted BOM',
      part_number: fgCode,
      description: dd.product_description || dd.drawing_name || fgCode,
      model: dd.revision || '',
      manufacturer: items[0]?.manufacturer || '',
      file_name: fileName,
    });
    setExtractedItems(items);
    setWireConnections(wires);
    setDrawingNotes(notes);
    setActiveTab('bom');
  };

  // Trigger BOM extraction API with bom-extractor (Anthropic AI)
  const handleExtractBOM = async () => {
    if (!selectedFile) {
      alert('Please select a CAD drawing or PDF document.');
      return;
    }

    try {
      setIsExtracting(true);
      setErrorMsg('');
      const formData = new FormData();
      formData.append('file', selectedFile);

      const res = await axios.post(`/api/bom/v2/extract?mode=${extractMode}`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      if (res.data && res.data.drawing_details) {
        setLastExtractedFile(selectedFile);
        applyV2Result(res.data, selectedFile.name);
        setShowExtractModal(false);
        setShowResultsModal(true);
        setSelectedFile(null);
      } else {
        alert(res.data?.detail || 'Extraction failed.');
      }
    } catch (err) {
      console.error('Extraction error:', err);
      alert(err.response?.data?.detail || 'Extraction failed. Please verify your document.');
    } finally {
      setIsExtracting(false);
    }
  };

  const handleRecheckFlagged = async () => {
    if (!lastExtractedFile || !v2Result) return;
    try {
      setIsRechecking(true);
      const formData = new FormData();
      formData.append('file', lastExtractedFile);
      formData.append('bom', JSON.stringify(v2Result));
      const res = await axios.post('/api/bom/v2/recheck', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      if (res.data && res.data.drawing_details) {
        applyV2Result(res.data, resultsHeader.file_name || lastExtractedFile.name);
      }
    } catch (err) {
      console.error('Recheck error:', err);
      alert(err.response?.data?.detail || 'Recheck failed.');
    } finally {
      setIsRechecking(false);
    }
  };

  // Edit handlers for BOM items
  const handleItemChange = (index, field, value) => {
    const updated = [...extractedItems];
    updated[index] = { ...updated[index], [field]: value };
    setExtractedItems(updated);
  };

  const handleAddRow = () => {
    setExtractedItems([
      ...extractedItems,
      {
        sl_no: extractedItems.length + 1,
        fg: resultsHeader.part_number || 'CA41005402',
        product: resultsHeader.product || 'Precharge Harness',
        product_desc: resultsHeader.description || 'PRECHARGE HARNESS',
        part_number: '-',
        description: '',
        item_desc: '',
        details: '',
        mfg_part_no: '-',
        manufacturer: resultsHeader.manufacturer || 'EULER',
        website: 'https://aequm.com',
        qty: 1,
        um: 'Nos',
      },
    ]);
  };

  const handleDeleteRow = (index) => {
    const updated = extractedItems.filter((_, i) => i !== index);
    setExtractedItems(updated);
  };

  // Edit handlers for Wire connections
  const handleWireChange = (index, field, value) => {
    const updated = [...wireConnections];
    updated[index] = { ...updated[index], [field]: value };
    setWireConnections(updated);
  };

  const handleAddWire = () => {
    setWireConnections([
      ...wireConnections,
      {
        wire_no: String(wireConnections.length + 1),
        circuit_no: '',
        size: '1',
        color: 'O',
        from_location: '',
        from_cavity: '',
        to_location: '',
        to_cavity: '6',
        wire_type: 'FLRY-B',
        shield: '-',
      },
    ]);
  };

  const handleDeleteWire = (index) => {
    const updated = wireConnections.filter((_, i) => i !== index);
    setWireConnections(updated);
  };

  // Edit handlers for Notes
  const handleNoteChange = (index, value) => {
    const updated = [...drawingNotes];
    updated[index] = value;
    setDrawingNotes(updated);
  };

  const handleAddNote = () => {
    setDrawingNotes([...drawingNotes, `${drawingNotes.length + 1}. `]);
  };

  const handleDeleteNote = (index) => {
    const updated = drawingNotes.filter((_, i) => i !== index);
    setDrawingNotes(updated);
  };

  // Save BOM to backend database
  const handleSaveBOM = async () => {
    if (!extractedItems || extractedItems.length === 0) {
      alert('Please add at least one BOM item before saving.');
      return;
    }

    try {
      setIsSaving(true);
      const payload = {
        product: resultsHeader.product || 'Precharge Harness',
        part_number: resultsHeader.part_number || 'CA41005402',
        description: resultsHeader.description || 'PRECHARGE HARNESS',
        model: resultsHeader.model || '',
        manufacturer: resultsHeader.manufacturer || 'EULER',
        file_name: resultsHeader.file_name || 'drawing.pdf',
        items: extractedItems,
        wire_connections: wireConnections,
        notes: drawingNotes,
      };

      const res = await axios.post('/api/bom/save', payload);
      if (res.data && res.data.status === 'success') {
        setSuccessMsg(res.data.message || 'BOM successfully saved to database.');
        setShowResultsModal(false);
        fetchRecords(searchQuery);
        setTimeout(() => setSuccessMsg(''), 5000);
      } else {
        alert('Failed to save BOM details.');
      }
    } catch (err) {
      console.error('Error saving BOM:', err);
      alert(err.response?.data?.detail || 'Error saving BOM details.');
    } finally {
      setIsSaving(false);
    }
  };

  // Export current table items to Excel (.xlsx)
  const handleDownloadExcel = async () => {
    if (v2Result) {
      try {
        const res = await axios.post('/api/bom/v2/export', v2Result, { responseType: 'blob' });
        const url = window.URL.createObjectURL(new Blob([res.data]));
        const a = document.createElement('a');
        a.href = url;
        a.download = `${resultsHeader.part_number || 'BOM'}_BOM.xlsx`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.URL.revokeObjectURL(url);
        return;
      } catch (err) {
        console.error('v2 Excel export failed, falling back:', err);
      }
    }

    const wb = XLSX.utils.book_new();

    // Sheet 1: Bill of Material (matching Image 1)
    const bomRows = extractedItems.map((item, idx) => ({
      'sl no': item.sl_no || idx + 1,
      'FG': item.fg || resultsHeader.part_number,
      'Part Number': item.part_number || '-',
      'Description': item.description || item.item_desc || '',
      'Details': item.details || '',
      'MFG Part No': item.mfg_part_no || '-',
      'Manufacturer': item.manufacturer || resultsHeader.manufacturer,
      'Qty': item.qty ?? 1,
      'UM': item.um || 'Nos',
    }));
    const wsBom = XLSX.utils.json_to_sheet(bomRows);
    XLSX.utils.book_append_sheet(wb, wsBom, 'Bill of Material');

    // Sheet 2: Wire Connections (matching Image 2)
    if (wireConnections && wireConnections.length > 0) {
      const wireRows = wireConnections.map((w, idx) => ({
        'Wire No.': w.wire_no || idx + 1,
        'Size': w.size || '1',
        'Color': w.color || '',
        'From': w.from_location || '',
        'From Cavity': w.from_cavity || '',
        'To': w.to_location || '',
        'To Cavity': w.to_cavity || '',
        'Wire Type': w.wire_type || 'FLRY-B',
        'Shield': w.shield || '-',
      }));
      const wsWires = XLSX.utils.json_to_sheet(wireRows);
      XLSX.utils.book_append_sheet(wb, wsWires, 'Wire Connections');
    }

    // Sheet 3: Notes (matching Image 3)
    if (drawingNotes && drawingNotes.length > 0) {
      const noteRows = drawingNotes.map((note) => ({
        'Note Text': note,
      }));
      const wsNotes = XLSX.utils.json_to_sheet(noteRows);
      XLSX.utils.book_append_sheet(wb, wsNotes, 'Note Text');
    }

    const baseName = resultsHeader.part_number
      ? `${resultsHeader.part_number}_${resultsHeader.product.replace(/\s+/g, '_')}`
      : 'BOM_Extraction';
    XLSX.writeFile(wb, `${baseName}.xlsx`);
  };

  return (
    <div className="bg-white min-vh-100 p-4 w-100" style={{ fontFamily: 'Segoe UI, -apple-system, BlinkMacSystemFont, Roboto, sans-serif' }}>
      {/* Toast Notification */}
      {successMsg && (
        <div className="alert alert-success d-flex align-items-center justify-content-between py-2 px-3 mb-4 rounded-2 border-0 shadow-sm" style={{ backgroundColor: '#dcfce7', color: '#15803d' }}>
          <div className="d-flex align-items-center gap-2">
            <i className="fas fa-check-circle"></i>
            <span className="fw-medium">{successMsg}</span>
          </div>
          <button type="button" className="btn-close btn-sm" onClick={() => setSuccessMsg('')}></button>
        </div>
      )}

      {errorMsg && (
        <div className="alert alert-danger d-flex align-items-center justify-content-between py-2 px-3 mb-4 rounded-2 border-0 shadow-sm" style={{ backgroundColor: '#fee2e2', color: '#b91c1c' }}>
          <div className="d-flex align-items-center gap-2">
            <i className="fas fa-exclamation-circle"></i>
            <span className="fw-medium">{errorMsg}</span>
          </div>
          <button type="button" className="btn-close btn-sm" onClick={() => setErrorMsg('')}></button>
        </div>
      )}

      {/* Top Header Section */}
      <div className="d-flex flex-wrap align-items-center justify-content-between pb-3 mb-4 border-bottom gap-3">
        <div className="d-flex align-items-center gap-3">
          {onBack && (
            <button
              type="button"
              className="btn btn-outline-secondary btn-sm px-3 py-1 rounded-2 me-1"
              onClick={onBack}
              title="Return to Admin Portal"
            >
              <i className="fas fa-arrow-left me-1"></i> Back
            </button>
          )}
          <div
            className="d-flex align-items-center justify-content-center rounded-3 shadow-sm"
            style={{ width: 46, height: 46, backgroundColor: '#eff6ff', color: '#2563eb' }}
          >
            <i className="fas fa-cube fs-4"></i>
          </div>
          <div>
            <h2 className="fw-bold mb-0 text-dark" style={{ fontSize: 22, letterSpacing: '-0.3px' }}>
              Bill of Materials
            </h2>
            <p className="text-muted small mb-0" style={{ fontSize: 13.5 }}>
              Upload CAD/PDF and extract BOM details with Anthropic AI
            </p>
          </div>
        </div>

        <button
          type="button"
          className="btn btn-primary px-3 py-2 fw-semibold d-inline-flex align-items-center gap-2 rounded-2 shadow-sm"
          style={{ backgroundColor: '#0d6efd', borderColor: '#0d6efd', fontSize: 14 }}
          onClick={() => {
            setSelectedFile(null);
            setShowExtractModal(true);
          }}
        >
          <i className="fas fa-plus"></i> Extract BOM
        </button>
      </div>

      {/* Search Bar */}
      <div className="mb-4" style={{ maxWidth: 440 }}>
        <div className="input-group shadow-sm rounded-2">
          <span className="input-group-text bg-white border-end-0 text-muted">
            <i className="fas fa-search"></i>
          </span>
          <input
            type="text"
            className="form-control border-start-0 ps-1"
            placeholder="Search by product, part number, or description..."
            value={searchQuery}
            onChange={handleSearch}
            style={{ fontSize: 14 }}
          />
          {searchQuery && (
            <button
              className="btn btn-outline-secondary border-start-0"
              type="button"
              onClick={() => {
                setSearchQuery('');
                fetchRecords('');
              }}
            >
              <i className="fas fa-times"></i>
            </button>
          )}
        </div>
      </div>

      {/* Basic BOM Records Table */}
      <div className="card border rounded-3 shadow-sm overflow-hidden mb-4">
        <div className="table-responsive">
          <table className="table table-hover align-middle mb-0" style={{ fontSize: 14 }}>
            <thead style={{ backgroundColor: '#f8fafc', borderBottom: '2px solid #e2e8f0' }}>
              <tr>
                <th className="py-3 px-4 text-dark fw-semibold" style={{ width: '22%' }}>Product</th>
                <th className="py-3 px-4 text-dark fw-semibold" style={{ width: '20%' }}>Part Number (FG)</th>
                <th className="py-3 px-4 text-dark fw-semibold" style={{ width: '32%' }}>Description</th>
                <th className="py-3 px-4 text-dark fw-semibold" style={{ width: '14%' }}>Total Items</th>
                <th className="py-3 px-4 text-dark fw-semibold text-end" style={{ width: '12%' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="5" className="text-center py-5 text-muted">
                    <div className="spinner-border spinner-border-sm text-primary me-2" role="status"></div>
                    Loading BOM records...
                  </td>
                </tr>
              ) : records.length === 0 ? (
                <tr>
                  <td colSpan="5" className="text-center py-5 text-muted">
                    <i className="fas fa-cube fs-2 mb-2 d-block text-secondary opacity-50"></i>
                    No Bill of Materials found. Click <strong>+ Extract BOM</strong> above to upload CAD drawings or PDFs.
                  </td>
                </tr>
              ) : (
                records.map((r) => (
                  <tr key={r.id}>
                    <td className="py-3 px-4 fw-medium text-dark">{r.product || '—'}</td>
                    <td className="py-3 px-4 text-dark fw-semibold">{r.part_number || '—'}</td>
                    <td className="py-3 px-4 text-muted">{r.description || '—'}</td>
                    <td className="py-3 px-4">
                      <span className="badge bg-light text-dark border px-2 py-1">
                        {r.total_items} items
                      </span>
                    </td>
                    <td className="py-3 px-4 text-end">
                      <button
                        type="button"
                        className="btn btn-outline-primary btn-sm px-3 py-1 rounded-2 fw-medium d-inline-flex align-items-center gap-1 shadow-sm"
                        style={{ borderColor: '#0d6efd', color: '#0d6efd', fontSize: 13 }}
                        onClick={() => handleViewRecord(r)}
                      >
                        <i className="fas fa-eye"></i> View
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ============================================================== */}
      {/* POPUP 1: EXTRACT BOM MODAL (ANTHROPIC VISION AI)                */}
      {/* ============================================================== */}
      {showExtractModal && (
        <div
          className="modal fade show d-block"
          tabIndex="-1"
          style={{ backgroundColor: 'rgba(15, 23, 42, 0.45)', backdropFilter: 'blur(3px)' }}
        >
          <div className="modal-dialog modal-dialog-centered" style={{ maxWidth: 580 }}>
            <div className="modal-content border-0 shadow-lg rounded-3 overflow-hidden">
              {/* Modal Header */}
              <div className="modal-header border-bottom px-4 pt-4 pb-3 align-items-start">
                <div>
                  <h5 className="modal-title fw-bold text-dark mb-1" style={{ fontSize: 18 }}>
                    Extract BOM with Anthropic AI
                  </h5>
                  <p className="text-muted small mb-0" style={{ fontSize: 13 }}>
                    Upload your CAD drawing or PDF document to extract BOM components, wire runs, and notes.
                  </p>
                </div>
                <button
                  type="button"
                  className="btn-close"
                  aria-label="Close"
                  disabled={isExtracting}
                  onClick={() => setShowExtractModal(false)}
                ></button>
              </div>

              {/* Modal Body */}
              <div className="modal-body px-4 py-4">
                {/* Drag and Drop Box */}
                <div
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                  className={`text-center p-4 rounded-3 transition-all ${
                    isDragOver ? 'border-primary bg-primary bg-opacity-10' : 'border-2 border-dashed'
                  }`}
                  style={{
                    border: '2px dashed #93c5fd',
                    backgroundColor: isDragOver ? '#eff6ff' : '#f8fafc',
                    cursor: 'pointer',
                  }}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <input
                    type="file"
                    ref={fileInputRef}
                    style={{ display: 'none' }}
                    accept=".pdf,.dwg,.dxf,.png,.jpg,.jpeg"
                    onChange={handleFileChange}
                  />

                  <div className="mb-3">
                    <div
                      className="rounded-circle d-inline-flex align-items-center justify-content-center"
                      style={{ width: 60, height: 60, backgroundColor: '#e0f2fe', color: '#0284c7' }}
                    >
                      <i className="fas fa-cloud-upload-alt fs-2"></i>
                    </div>
                  </div>

                  <p className="fw-semibold text-dark mb-1" style={{ fontSize: 15 }}>
                    Drag & drop file here
                  </p>
                  <p className="text-muted small mb-3">or</p>

                  <button
                    type="button"
                    className="btn btn-primary btn-sm px-3 py-2 fw-semibold rounded-2 shadow-sm"
                    style={{ backgroundColor: '#0d6efd', borderColor: '#0d6efd' }}
                    onClick={(e) => {
                      e.stopPropagation();
                      fileInputRef.current?.click();
                    }}
                  >
                    <i className="fas fa-folder me-1"></i> Browse Files
                  </button>

                  <p className="text-muted mt-3 mb-0" style={{ fontSize: 11.5 }}>
                    Supports: PDF drawing, PNG, JPG, TIFF, BMP, WEBP
                  </p>
                </div>

                <div className="mt-3 d-flex align-items-center justify-content-between">
                  <label className="form-label mb-0 fw-semibold text-dark" style={{ fontSize: 13 }}>
                    Detail Mode:
                  </label>
                  <select
                    className="form-select form-select-sm w-auto"
                    value={extractMode}
                    disabled={isExtracting}
                    onChange={(e) => setExtractMode(e.target.value)}
                  >
                    <option value="auto">Auto (recommended)</option>
                    <option value="standard">Standard (fast, overview only)</option>
                    <option value="high">High (tile every page, complex model)</option>
                  </select>
                </div>

                {/* Selected File Feedback */}
                {selectedFile && (
                  <div className="mt-3 p-3 bg-light border rounded-2 d-flex align-items-center justify-content-between">
                    <div className="d-flex align-items-center gap-2 overflow-hidden">
                      <i className="fas fa-file-pdf text-danger fs-4"></i>
                      <div className="text-truncate">
                        <div className="fw-semibold text-dark text-truncate" style={{ fontSize: 13.5 }}>
                          {selectedFile.name}
                        </div>
                        <div className="text-muted" style={{ fontSize: 11.5 }}>
                          {(selectedFile.size / 1024).toFixed(1)} KB
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-link btn-sm text-danger p-0 ms-2"
                      onClick={() => setSelectedFile(null)}
                      title="Remove file"
                    >
                      <i className="fas fa-times-circle fs-5"></i>
                    </button>
                  </div>
                )}
              </div>

              {/* Modal Footer */}
              <div className="modal-footer border-top px-4 py-3 bg-light d-flex justify-content-end gap-2">
                <button
                  type="button"
                  className="btn btn-outline-secondary px-3 py-1 fw-medium rounded-2"
                  disabled={isExtracting}
                  onClick={() => setShowExtractModal(false)}
                  style={{ fontSize: 14 }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-primary px-4 py-1 fw-semibold rounded-2 shadow-sm d-inline-flex align-items-center gap-2"
                  style={{ backgroundColor: '#0d6efd', borderColor: '#0d6efd', fontSize: 14 }}
                  disabled={isExtracting || !selectedFile}
                  onClick={handleExtractBOM}
                >
                  {isExtracting ? (
                    <>
                      <span className="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span>
                      Extracting with Claude AI...
                    </>
                  ) : (
                    'Extract BOM'
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* POPUP 2: EXTRACTION RESULTS MODAL (WITH TABS FOR BOM, RUN LIST, NOTES) */}
      {/* ============================================================== */}
      {showResultsModal && (
        <div
          className="modal fade show d-block"
          tabIndex="-1"
          style={{ backgroundColor: 'rgba(15, 23, 42, 0.55)', backdropFilter: 'blur(3px)' }}
        >
          <div className="modal-dialog modal-xl modal-dialog-centered" style={{ maxWidth: '95%' }}>
            <div className="modal-content border-0 shadow-lg rounded-3 overflow-hidden">
              {/* Header */}
              <div className="modal-header border-bottom px-4 py-3 align-items-center">
                <div className="d-flex align-items-center gap-2">
                  <div
                    className="rounded-circle d-flex align-items-center justify-content-center text-primary"
                    style={{ width: 34, height: 34, backgroundColor: '#eff6ff' }}
                  >
                    <i className="fas fa-cube"></i>
                  </div>
                  <div>
                    <h5 className="modal-title fw-bold text-dark mb-0" style={{ fontSize: 18 }}>
                      BOM Extraction Results
                    </h5>
                    <small className="text-muted">
                      {resultsHeader.part_number} &bull; {resultsHeader.product} ({resultsHeader.manufacturer || 'OEM'})
                    </small>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn-close"
                  aria-label="Close"
                  disabled={isSaving}
                  onClick={() => setShowResultsModal(false)}
                ></button>
              </div>

              {/* Sub-Header Tabs & Status Banner */}
              <div className="px-4 pt-3 pb-0 border-bottom bg-light">
                {/* Banner */}
                <div
                  className="d-flex align-items-center justify-content-between p-3 mb-3 rounded-2 border"
                  style={{ backgroundColor: '#eff6ff', borderColor: '#bfdbfe', color: '#1e40af' }}
                >
                  <div className="d-flex align-items-center gap-2 flex-wrap">
                    <i className="fas fa-check-circle text-primary fs-5"></i>
                    <span className="fw-semibold" style={{ fontSize: 14 }}>
                      File: {resultsHeader.file_name || 'drawing.pdf'} &bull; {extractedItems.length} BOM Items &bull; {wireConnections.length} Wire Connections &bull; {drawingNotes.length} Notes
                    </span>
                    {v2Result?.confidence && (
                      <span className="badge bg-white text-dark border ms-2" style={{ fontSize: 12 }}>
                        Confidence: {v2Result.confidence.overall}% ({v2Result.confidence.needs_review} to review)
                      </span>
                    )}
                  </div>
                  <div className="d-flex gap-2">
                    {v2Result?.confidence?.needs_review > 0 && lastExtractedFile && (
                      <button
                        type="button"
                        className="btn btn-sm btn-warning rounded-2 py-1 px-3 fw-semibold"
                        disabled={isRechecking}
                        onClick={handleRecheckFlagged}
                        style={{ fontSize: 12.5 }}
                      >
                        {isRechecking ? 'Rechecking...' : `Recheck Flagged (${v2Result.confidence.needs_review})`}
                      </button>
                    )}
                    {activeTab === 'bom' && (
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-primary rounded-2 py-1 px-3 fw-medium"
                        onClick={handleAddRow}
                        style={{ fontSize: 12.5 }}
                      >
                        <i className="fas fa-plus me-1"></i> Add BOM Item
                      </button>
                    )}
                    {activeTab === 'wires' && (
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-primary rounded-2 py-1 px-3 fw-medium"
                        onClick={handleAddWire}
                        style={{ fontSize: 12.5 }}
                      >
                        <i className="fas fa-plus me-1"></i> Add Wire Run
                      </button>
                    )}
                    {activeTab === 'notes' && (
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-primary rounded-2 py-1 px-3 fw-medium"
                        onClick={handleAddNote}
                        style={{ fontSize: 12.5 }}
                      >
                        <i className="fas fa-plus me-1"></i> Add Note
                      </button>
                    )}
                  </div>
                </div>

                {/* Tabs */}
                <ul className="nav nav-tabs border-bottom-0">
                  <li className="nav-item">
                    <button
                      className={`nav-link fw-semibold px-4 py-2 ${activeTab === 'bom' ? 'active text-primary border-bottom border-primary border-3' : 'text-muted'}`}
                      onClick={() => setActiveTab('bom')}
                      style={{ fontSize: 14 }}
                    >
                      <i className="fas fa-list-alt me-2"></i>Bill of Material ({extractedItems.length})
                    </button>
                  </li>
                  <li className="nav-item">
                    <button
                      className={`nav-link fw-semibold px-4 py-2 ${activeTab === 'wires' ? 'active text-primary border-bottom border-primary border-3' : 'text-muted'}`}
                      onClick={() => setActiveTab('wires')}
                      style={{ fontSize: 14 }}
                    >
                      <i className="fas fa-network-wired me-2"></i>Wire Connections ({wireConnections.length})
                    </button>
                  </li>
                  <li className="nav-item">
                    <button
                      className={`nav-link fw-semibold px-4 py-2 ${activeTab === 'notes' ? 'active text-primary border-bottom border-primary border-3' : 'text-muted'}`}
                      onClick={() => setActiveTab('notes')}
                      style={{ fontSize: 14 }}
                    >
                      <i className="fas fa-sticky-note me-2"></i>Note Text ({drawingNotes.length})
                    </button>
                  </li>
                </ul>
              </div>

              {/* Body Content */}
              <div className="modal-body p-4" style={{ maxHeight: '68vh', overflowY: 'auto' }}>
                {/* TAB 1: BILL OF MATERIAL (MATCHING IMAGE 1) */}
                {activeTab === 'bom' && (
                  <div className="table-responsive border rounded-3 shadow-sm">
                    <table className="table table-bordered table-hover align-middle mb-0" style={{ fontSize: 13 }}>
                      <thead style={{ backgroundColor: '#0f294a', color: '#ffffff' }}>
                        <tr>
                          <th className="py-2 px-2 text-center" style={{ width: 55, color: '#fff' }}>sl no</th>
                          <th className="py-2 px-2" style={{ width: 120, color: '#fff' }}>FG</th>
                          <th className="py-2 px-2" style={{ width: 110, color: '#fff' }}>Part Number</th>
                          <th className="py-2 px-2" style={{ minWidth: 180, color: '#fff' }}>Description</th>
                          <th className="py-2 px-2" style={{ minWidth: 260, color: '#fff' }}>Details</th>
                          <th className="py-2 px-2" style={{ width: 120, color: '#fff' }}>MFG Part No</th>
                          <th className="py-2 px-2" style={{ width: 120, color: '#fff' }}>Manufacturer</th>
                          <th className="py-2 px-2 text-center" style={{ width: 70, color: '#fff' }}>Qty</th>
                          <th className="py-2 px-2 text-center" style={{ width: 65, color: '#fff' }}>UM</th>
                          <th className="py-2 px-1 text-center" style={{ width: 45 }}></th>
                        </tr>
                      </thead>
                      <tbody>
                        {extractedItems.map((item, index) => (
                          <tr key={index}>
                            <td className="p-1 text-center text-muted fw-bold">{item.sl_no || index + 1}</td>
                            <td className="p-1">
                              <input
                                type="text"
                                className="form-control form-control-sm border-0 bg-transparent px-1 fw-semibold text-dark"
                                value={item.fg || resultsHeader.part_number}
                                onChange={(e) => handleItemChange(index, 'fg', e.target.value)}
                              />
                            </td>
                            <td className="p-1">
                              <input
                                type="text"
                                className="form-control form-control-sm border-0 bg-transparent px-1"
                                value={item.part_number || '-'}
                                onChange={(e) => handleItemChange(index, 'part_number', e.target.value)}
                              />
                            </td>
                            <td className="p-1">
                              <input
                                type="text"
                                className="form-control form-control-sm border-0 bg-transparent px-1 fw-semibold text-dark"
                                value={item.description || item.item_desc || ''}
                                onChange={(e) => {
                                  handleItemChange(index, 'description', e.target.value);
                                  handleItemChange(index, 'item_desc', e.target.value);
                                }}
                              />
                            </td>
                            <td className="p-1">
                              <input
                                type="text"
                                className="form-control form-control-sm border-0 bg-transparent px-1 text-muted"
                                value={item.details || ''}
                                onChange={(e) => handleItemChange(index, 'details', e.target.value)}
                                placeholder="Details..."
                              />
                            </td>
                            <td className="p-1">
                              <input
                                type="text"
                                className="form-control form-control-sm border-0 bg-transparent px-1"
                                value={item.mfg_part_no || '-'}
                                onChange={(e) => handleItemChange(index, 'mfg_part_no', e.target.value)}
                              />
                            </td>
                            <td className="p-1">
                              <input
                                type="text"
                                className="form-control form-control-sm border-0 bg-transparent px-1"
                                value={item.manufacturer || resultsHeader.manufacturer}
                                onChange={(e) => handleItemChange(index, 'manufacturer', e.target.value)}
                              />
                            </td>
                            <td className="p-1 text-center" style={{ maxWidth: 70 }}>
                              <input
                                type="number"
                                className="form-control form-control-sm text-center border-0 bg-transparent px-1"
                                value={item.qty ?? 1}
                                onChange={(e) => handleItemChange(index, 'qty', parseFloat(e.target.value) || 0)}
                              />
                            </td>
                            <td className="p-1 text-center" style={{ maxWidth: 65 }}>
                              <input
                                type="text"
                                className="form-control form-control-sm text-center border-0 bg-transparent px-1"
                                value={item.um || 'Nos'}
                                onChange={(e) => handleItemChange(index, 'um', e.target.value)}
                              />
                            </td>
                            <td className="p-1 text-center">
                              <button
                                type="button"
                                className="btn btn-link btn-sm text-danger p-0"
                                title="Delete row"
                                onClick={() => handleDeleteRow(index)}
                              >
                                <i className="fas fa-trash-alt"></i>
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* TAB 2: WIRE CONNECTIONS / RUN LIST (MATCHING IMAGE 2) */}
                {activeTab === 'wires' && (
                  <div className="table-responsive border rounded-3 shadow-sm">
                    <table className="table table-bordered table-hover align-middle mb-0" style={{ fontSize: 13 }}>
                      <thead style={{ backgroundColor: '#0f294a', color: '#ffffff' }}>
                        <tr>
                          <th className="py-2 px-2 text-center" style={{ width: 70, color: '#fff' }}>Wire No.</th>
                          <th className="py-2 px-2 text-center" style={{ width: 60, color: '#fff' }}>Size</th>
                          <th className="py-2 px-2 text-center" style={{ width: 65, color: '#fff' }}>Color</th>
                          <th className="py-2 px-2" style={{ minWidth: 180, color: '#fff' }}>From</th>
                          <th className="py-2 px-2 text-center" style={{ width: 100, color: '#fff' }}>From Cavity</th>
                          <th className="py-2 px-2" style={{ minWidth: 180, color: '#fff' }}>To</th>
                          <th className="py-2 px-2 text-center" style={{ width: 100, color: '#fff' }}>To Cavity</th>
                          <th className="py-2 px-2 text-center" style={{ width: 100, color: '#fff' }}>Wire Type</th>
                          <th className="py-2 px-2 text-center" style={{ width: 65, color: '#fff' }}>Shield</th>
                          <th className="py-2 px-1 text-center" style={{ width: 45 }}></th>
                        </tr>
                      </thead>
                      <tbody>
                        {wireConnections.map((w, index) => (
                          <tr key={index}>
                            <td className="p-1 text-center">
                              <input
                                type="text"
                                className="form-control form-control-sm text-center border-0 bg-transparent px-1 fw-bold text-dark"
                                value={w.wire_no || index + 1}
                                onChange={(e) => handleWireChange(index, 'wire_no', e.target.value)}
                              />
                            </td>
                            <td className="p-1 text-center">
                              <input
                                type="text"
                                className="form-control form-control-sm text-center border-0 bg-transparent px-1"
                                value={w.size || '1'}
                                onChange={(e) => handleWireChange(index, 'size', e.target.value)}
                              />
                            </td>
                            <td className="p-1 text-center">
                              <input
                                type="text"
                                className="form-control form-control-sm text-center border-0 bg-transparent px-1 fw-semibold text-primary"
                                value={w.color || 'O'}
                                onChange={(e) => handleWireChange(index, 'color', e.target.value)}
                              />
                            </td>
                            <td className="p-1">
                              <input
                                type="text"
                                className="form-control form-control-sm border-0 bg-transparent px-1 fw-semibold text-dark"
                                value={w.from_location || ''}
                                onChange={(e) => handleWireChange(index, 'from_location', e.target.value)}
                                placeholder="Origin Component"
                              />
                            </td>
                            <td className="p-1 text-center">
                              <input
                                type="text"
                                className="form-control form-control-sm text-center border-0 bg-transparent px-1"
                                value={w.from_cavity || ''}
                                onChange={(e) => handleWireChange(index, 'from_cavity', e.target.value)}
                                placeholder="Pin"
                              />
                            </td>
                            <td className="p-1">
                              <input
                                type="text"
                                className="form-control form-control-sm border-0 bg-transparent px-1 fw-semibold text-dark"
                                value={w.to_location || ''}
                                onChange={(e) => handleWireChange(index, 'to_location', e.target.value)}
                                placeholder="Target Component"
                              />
                            </td>
                            <td className="p-1 text-center">
                              <input
                                type="text"
                                className="form-control form-control-sm text-center border-0 bg-transparent px-1"
                                value={w.to_cavity || ''}
                                onChange={(e) => handleWireChange(index, 'to_cavity', e.target.value)}
                                placeholder="Pin"
                              />
                            </td>
                            <td className="p-1 text-center">
                              <input
                                type="text"
                                className="form-control form-control-sm text-center border-0 bg-transparent px-1"
                                value={w.wire_type || 'FLRY-B'}
                                onChange={(e) => handleWireChange(index, 'wire_type', e.target.value)}
                              />
                            </td>
                            <td className="p-1 text-center text-muted">
                              <input
                                type="text"
                                className="form-control form-control-sm text-center border-0 bg-transparent px-1 text-muted"
                                value={w.shield || '-'}
                                onChange={(e) => handleWireChange(index, 'shield', e.target.value)}
                              />
                            </td>
                            <td className="p-1 text-center">
                              <button
                                type="button"
                                className="btn btn-link btn-sm text-danger p-0"
                                title="Delete wire"
                                onClick={() => handleDeleteWire(index)}
                              >
                                <i className="fas fa-trash-alt"></i>
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* TAB 3: NOTE TEXT (MATCHING IMAGE 3) */}
                {activeTab === 'notes' && (
                  <div className="border rounded-3 shadow-sm bg-white p-3">
                    <div className="p-2 mb-3 rounded fw-bold text-white" style={{ backgroundColor: '#0f294a', fontSize: 13.5 }}>
                      Note Text
                    </div>
                    {drawingNotes.map((note, index) => (
                      <div key={index} className="d-flex align-items-center gap-2 mb-2 pb-2 border-bottom">
                        <span className="badge bg-light text-dark border px-2 py-1" style={{ minWidth: 32 }}>
                          {index + 1}
                        </span>
                        <input
                          type="text"
                          className="form-control form-control-sm border-0 bg-light px-2"
                          value={note}
                          onChange={(e) => handleNoteChange(index, e.target.value)}
                        />
                        <button
                          type="button"
                          className="btn btn-link btn-sm text-danger p-0 ms-2"
                          onClick={() => handleDeleteNote(index)}
                          title="Delete note"
                        >
                          <i className="fas fa-trash-alt"></i>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="modal-footer border-top px-4 py-3 bg-light d-flex justify-content-end gap-2">
                <button
                  type="button"
                  className="btn btn-outline-secondary px-3 py-2 fw-medium rounded-2"
                  disabled={isSaving}
                  onClick={() => setShowResultsModal(false)}
                  style={{ fontSize: 14 }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-outline-success px-3 py-2 fw-semibold rounded-2 d-inline-flex align-items-center gap-1 shadow-sm"
                  onClick={handleDownloadExcel}
                  style={{ fontSize: 14 }}
                >
                  <i className="fas fa-file-excel"></i> Download Excel
                </button>
                <button
                  type="button"
                  className="btn btn-primary px-4 py-2 fw-semibold rounded-2 shadow-sm d-inline-flex align-items-center gap-2"
                  style={{ backgroundColor: '#0d6efd', borderColor: '#0d6efd', fontSize: 14 }}
                  disabled={isSaving}
                  onClick={handleSaveBOM}
                >
                  {isSaving ? (
                    <>
                      <span className="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span>
                      Saving BOM...
                    </>
                  ) : (
                    'Save BOM'
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
