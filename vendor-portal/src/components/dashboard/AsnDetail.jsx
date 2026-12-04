import React, { useState, useEffect } from 'react';
import axios from 'axios';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import 'jspdf-autotable';
import QRCode from 'qrcode';
import Button from '../common/Button';
import { generateAsnPdf } from '../../utils/pdfGenerator';
import { formatAsnNumber } from '../../utils/formatters';

const AsnDetail = ({ asnId, onBack }) => {
  const [asn, setAsn] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const fetchAsnDetails = async () => {
      setLoading(true);
      setError(null);

      // Fallback/Mock data matching the selected ID
      const mockAsns = {
        'ASN-2026-00121': {
          asn_number: 'ASN-2026-00121',
          po_reference: 'PO-2026-04588',
          despatch_date: '18 Jun 2026',
          expected_delivery: '22 Jun 2026',
          is_partial: false,
          despatch_address: 'Ambuja Cements, Survey No 47, Surat-Magdalla Road, Surat, Gujarat 395007',
          deliver_address: 'Plot 47, Peenya Industrial Area, Bangalore 560058',
          despatch_state: '27 — Gujarat',
          delivery_state: '29 — Karnataka',
          transport_mode: 'Road',
          carrier: '—',
          vehicle_no: '—',
          invoice_date: '—',
          packages: '4 Pallet',
          gross_weight: '82,000 KG',
          eway_bill: '—',
          eway_validity: '—',
          invoice_number: '—',
          status: 'Draft',
          status_slug: 'draft',
          status_badge: 'warning',
          lines: [
            { lineNo: '10', description: 'OPC 53 Grade Cement', hsn: '2523', despatchQty: 4000, uom: 'MT', batchNo: 'B-OPC-881', sloc: 'SL01' }
          ],
          documents: [
            { name: 'Tax Invoice', status: 'Pending Upload', mandatory: true },
            { name: 'E-Way Bill', status: 'Pending Upload', mandatory: true }
          ]
        },
        'ASN-2026-00112': {
          asn_number: 'ASN-2026-00112',
          po_reference: 'PO-2026-04512',
          despatch_date: '10 Jun 2026',
          expected_delivery: '13 Jun 2026',
          is_partial: true,
          despatch_address: 'Ambuja Cements, Survey No 47, Surat-Magdalla Road, Surat, Gujarat 395007',
          deliver_address: 'Plot 47, Peenya Industrial Area, Bangalore 560058',
          despatch_state: '27 — Gujarat',
          delivery_state: '29 — Karnataka',
          transport_mode: 'Road',
          carrier: 'Mahindra Logistics',
          vehicle_no: 'KA-19-AB-1234',
          invoice_date: '2026-06-10',
          packages: '50 Pallet',
          gross_weight: '2,52,000 KG',
          eway_bill: '240612345678',
          eway_validity: 'Valid: 13 Jun 2026',
          invoice_number: 'AMB/INV/2026/0556',
          status: 'Submitted',
          status_slug: 'submitted',
          status_badge: 'success',
          lines: [
            { lineNo: '10', description: 'OPC 53 Grade Cement', hsn: '2523', despatchQty: 5000, uom: 'MT', batchNo: 'B-OPC-881', sloc: 'SL01' },
            { lineNo: '20', description: 'Packing Bags', hsn: '3923', despatchQty: 10000, uom: 'EA', batchNo: 'B-PBG-204', sloc: 'SL02' }
          ],
          documents: [
            { name: 'Tax Invoice', status: 'Uploaded', file: 'invoice_AMB_0556.pdf', mandatory: true },
            { name: 'E-Way Bill', status: 'Uploaded', file: 'ewb_240612345678.pdf', mandatory: true },
            { name: 'LR Note', status: 'Uploaded', file: 'lr_mhi_11245.pdf', mandatory: true }
          ]
        },
        'ASN-2026-00098': {
          asn_number: 'ASN-2026-00098',
          po_reference: 'PO-2026-04488',
          despatch_date: '20 May 2026',
          expected_delivery: '23 May 2026',
          is_partial: false,
          despatch_address: 'Ambuja Cements, Survey No 47, Surat-Magdalla Road, Surat, Gujarat 395007',
          deliver_address: 'Plot 47, Peenya Industrial Area, Bangalore 560058',
          despatch_state: '27 — Gujarat',
          delivery_state: '29 — Karnataka',
          transport_mode: 'Road',
          carrier: 'Blue Dart',
          vehicle_no: 'DL-01-XY-9081',
          invoice_date: '2026-06-25',
          packages: '12 Carton',
          gross_weight: '840 KG',
          eway_bill: '230522345671',
          eway_validity: 'Valid: 23 May 2026',
          invoice_number: 'AMB/INV/2026/0532',
          status: 'Delivered',
          status_slug: 'delivered',
          status_badge: 'info',
          lines: [
            { lineNo: '10', description: 'Electrical panels', hsn: '8537', despatchQty: 12, uom: 'EA', batchNo: 'B-ELE-401', sloc: 'SL01' }
          ],
          documents: [
            { name: 'Tax Invoice', status: 'Uploaded', file: 'invoice_AMB_0532.pdf', mandatory: true },
            { name: 'E-Way Bill', status: 'Uploaded', file: 'ewb_230522345671.pdf', mandatory: true }
          ]
        }
      };

      try {
        const token = localStorage.getItem('auth_token');
        const response = await axios.get(`/api/vendor/asns/${asnId}`, {
          headers: {
            'Authorization': `Bearer ${token}`
          }
        });
        if (response.data && response.data.data && response.data.data.asn) {
          const apiAsn = response.data.data.asn;

          const docs = [];
          if (apiAsn.taxInvoiceUrl) docs.push({ name: 'Tax Invoice', status: 'Uploaded', file: 'Uploaded', url: apiAsn.taxInvoiceUrl, mandatory: true });
          if (apiAsn.ewayBillUrl) docs.push({ name: 'E-Way Bill', status: 'Uploaded', file: 'Uploaded', url: apiAsn.ewayBillUrl, mandatory: true });
          if (apiAsn.packingListUrl) docs.push({ name: 'Packing List', status: 'Uploaded', file: 'Uploaded', url: apiAsn.packingListUrl, mandatory: false });
          if (apiAsn.pdirUrl) docs.push({ name: 'Pre-dispatch inspection report', status: 'Uploaded', file: 'Uploaded', url: apiAsn.pdirUrl, mandatory: false });
          if (apiAsn.deviationUrl) docs.push({ name: 'Deviation approval', status: 'Uploaded', file: 'Uploaded', url: apiAsn.deviationUrl, mandatory: false });
          if (apiAsn.othersUrl) docs.push({ name: 'Others', status: 'Uploaded', file: 'Uploaded', url: apiAsn.othersUrl, mandatory: false });

          let enrichedItems = (apiAsn.items || []).map(item => ({
            ...item,
            material_number: item.materialNumber || item.partNumber || '—',
            description: item.materialDescription || item.partNumber || '—',
            hsn: item.hsnCode || '—',
            uom: item.uom || '—',
            plant: item.plant || item.purchaseOrderItem?.plant || '—',
            warehouse: item.warehouse || item.purchaseOrderItem?.storageLocation || item.storageLocation || '—',
            sloc: item.storageLocation || item.purchaseOrderItem?.storageLocation || '—',
            bin: item.bin || '—'
          }));
          const fetchedPoDate = apiAsn.poDate || '—';

          const mapped = {
            asn_number: formatAsnNumber(apiAsn.asnNumber || apiAsn.asn_number || apiAsn.id || asnId, apiAsn.createdDate || apiAsn.dispatchDate),
            po_reference: apiAsn.poNumber,
            po_date: fetchedPoDate,
            despatch_date: apiAsn.dispatchDate,
            expected_delivery: apiAsn.expectedDelivery,
            is_partial: apiAsn.partial,
            despatch_address: apiAsn.dispatchAddress || '—',
            deliver_address: apiAsn.deliveryAddress || '—',
            transport_mode: apiAsn.modeOfTransport || 'Road',
            vehicle_no: apiAsn.vehicleNumber,
            carrier: apiAsn.transporterCode || apiAsn.transporterName || apiAsn.carrier || '—',
            lr_number: apiAsn.lrNumber || apiAsn.lr_number || '—',
            vendor_name: apiAsn.vendorName || apiAsn.vendor_name || '—',
            vendor_address: apiAsn.vendorAddress || apiAsn.vendor_address || '—',
            invoice_date: apiAsn.invoiceDate,
            packages: (apiAsn.packaging || '') + (apiAsn.noOfPackages ? ` - ${apiAsn.noOfPackages}` : ''),
            packages_count: apiAsn.noOfPackages || 0,
            no_of_pallets: apiAsn.noOfPallets || apiAsn.no_of_pallets || 0,
            no_of_cartons: apiAsn.noOfCartons || apiAsn.no_of_cartons || 0,
            no_of_boxes: apiAsn.noOfBoxes || apiAsn.no_of_boxes || 0,
            packaging_structure_json: apiAsn.packagingStructureJson || apiAsn.packaging_structure_json || null,
            gross_weight: apiAsn.grossWeight || apiAsn.gross_weight,
            is_import: apiAsn.isImport || apiAsn.is_import || false,
            forwarder_code: apiAsn.forwarderCode || apiAsn.forwarder_code || '',
            bill_of_lading_number: apiAsn.billOfLadingNumber || apiAsn.bill_of_lading_number || '',
            port_of_loading: apiAsn.portOfLoading || apiAsn.port_of_loading || '',
            port_of_discharge: apiAsn.portOfDischarge || apiAsn.port_of_discharge || '',
            vessel_voyage: apiAsn.vesselVoyage || apiAsn.vessel_voyage || '' || '0.000',
            net_weight: apiAsn.netWeight || apiAsn.net_weight || '0.000',
            eway_bill: apiAsn.ewayBill,
            eway_validity: apiAsn.ewbValidTo,
            invoice_number: apiAsn.invoiceNumber,
            vendor_delivery_note: apiAsn.vendorDeliveryNote || apiAsn.vendor_delivery_note || '—',
            status: apiAsn.status || 'SUBMITTED',
            status_slug: (apiAsn.status || 'submitted').toLowerCase(),
            status_badge: apiAsn.status === 'ALLOWED' ? 'success' : (apiAsn.status === 'REJECTED' ? 'danger' : 'warning'),
            asnPackages: (apiAsn.packages || []).map(p => ({
              packageNo: p.package_number || p.packageNumber,
              packId: p.pack_id || p.packId,
              parentPackId: p.parent_pack_id || p.parentPackId,
              packType: p.pack_type || p.packType,
              packMaterial: p.pack_material || p.packMaterial,
              materialDetails: p.material_details || p.materialDetails,
              quantity: p.quantity,
              netWeight: p.net_weight || p.netWeight,
              grossWeight: p.gross_weight || p.grossWeight,
              contentsJson: p.contents_json || p.contentsJson
            })),
            lines: enrichedItems.map(i => ({
              lineNo: i.lineNumber,
              description: i.description || i.partNumber,
              material_number: i.material_number || i.partNumber,
              hsn: i.hsn || '—',
              despatchQty: i.quantityShipped,
              uom: i.uom || '—',
              batchNo: i.batchHeatNumber || i.batch || '—',
              isBatchMaterial: Boolean(i.isBatchMaterial || i.batchHeatNumber || i.batch),
              plant: i.plant || '—',
              warehouse: i.warehouse || '—',
              sloc: i.sloc || '—',
              bin: i.bin || '—'
            })),
            documents: docs
          };
          setAsn(mapped);
        } else if (response.data && response.data.asn_number) {
          // Flat response from Workflow API — build full mapped object
          const flat = response.data;
          let flatDocs = [];
          if (flat.documents && Array.isArray(flat.documents) && flat.documents.length > 0) {
            flatDocs = flat.documents.filter(d => d.url || d.status === 'Uploaded');
          } else {
            if (flat.taxInvoiceUrl) flatDocs.push({ name: 'Tax Invoice', status: 'Uploaded', file: 'Uploaded', url: flat.taxInvoiceUrl, mandatory: true });
            if (flat.ewayBillUrl) flatDocs.push({ name: 'E-Way Bill', status: 'Uploaded', file: 'Uploaded', url: flat.ewayBillUrl, mandatory: true });
            if (flat.packingListUrl) flatDocs.push({ name: 'Packing List', status: 'Uploaded', file: 'Uploaded', url: flat.packingListUrl, mandatory: false });
            if (flat.pdirUrl) flatDocs.push({ name: 'Pre-dispatch inspection report', status: 'Uploaded', file: 'Uploaded', url: flat.pdirUrl, mandatory: false });
            if (flat.deviationUrl) flatDocs.push({ name: 'Deviation approval', status: 'Uploaded', file: 'Uploaded', url: flat.deviationUrl, mandatory: false });
            if (flat.othersUrl) flatDocs.push({ name: 'Others', status: 'Uploaded', file: 'Uploaded', url: flat.othersUrl, mandatory: false });
          }

          setAsn({
            asn_number: formatAsnNumber(flat.asnNumber || flat.asn_number || flat.id || asnId, flat.despatch_date || flat.createdDate),
            po_reference: flat.po_reference || '—',
            despatch_date: flat.despatch_date || '—',
            expected_delivery: flat.expected_delivery || '—',
            is_partial: flat.is_partial || false,
            despatch_address: flat.despatch_address || '—',
            deliver_address: flat.deliver_address || '—',
            transport_mode: flat.transport_mode || 'Road',
            vehicle_no: flat.vehicle_no || '—',
            carrier: flat.carrier || '—',
            lr_number: flat.lr_number || '—',
            invoice_date: flat.invoice_date || '—',
            invoice_number: flat.invoice_number || '—',
            packages: flat.packages || '—',
            packages_count: flat.packages_count || 0,
            gross_weight: flat.gross_weight || 'TBD',
            net_weight: flat.net_weight || 'TBD',
            eway_bill: flat.eway_bill || '—',
            eway_validity: flat.eway_validity || '—',
            vendor_name: flat.vendor_name || '—',
            vendor_address: flat.vendor_address || '—',
            status: flat.status || 'IN_TRANSIT',
            status_slug: (flat.status || 'in_transit').toLowerCase(),
            status_badge: flat.status === 'IN_TRANSIT' ? 'info' : (flat.status === 'DELIVERED' ? 'success' : 'warning'),
            asnPackages: [],
            lines: (flat.lines || []).map(l => ({
              lineNo: l.lineNo,
              description: l.description,
              material_number: l.description,
              hsn: l.hsn || '—',
              despatchQty: l.despatchQty,
              uom: l.uom || '—',
              batchNo: l.batchNo || '—',
              plant: l.plant || '—',
              warehouse: l.warehouse || l.sloc || '—',
              sloc: l.sloc || '—',
              bin: l.bin || '—'
            })),
            documents: flatDocs
          });
        } else {
          const m = mockAsns[asnId] || mockAsns['ASN-2026-00112'];
          setAsn(m ? { ...m, asn_number: formatAsnNumber(m.asn_number || asnId) } : null);
        }
      } catch (err) {
        console.warn('Using mock details for ASN', asnId);
        const m = mockAsns[asnId] || mockAsns['ASN-2026-00112'];
        setAsn(m ? { ...m, asn_number: formatAsnNumber(m.asn_number || asnId) } : null);
      } finally {
        setLoading(false);
      }
    };

    fetchAsnDetails();
  }, [asnId]);

  const handleDownloadExcel = () => {
    if (!asn) return;

    const headerData = [
      ['ASN Number', asn.asn_number],
      ['PO Reference', asn.po_reference],
      ['Status', asn.status],
      ['Despatch Date', asn.despatch_date],
      ['Expected Delivery', asn.expected_delivery],
      ['Carrier', asn.carrier || '—'],
      ['Gross Weight', asn.gross_weight],
      ['Transport Mode', asn.transport_mode],
      ['Vehicle Number', asn.vehicle_no || asn.vehicle_number || '—'],
      ['Invoice Number', asn.invoice_number || '—'],
      ['Invoice Date', asn.invoice_date || '—'],
      ['E-Way Bill Number', asn.eway_bill || '—'],
      ['E-Way Bill Validity', asn.eway_validity || '—'],
      ['Packages Count', asn.packages_count || '—'],
      ['Package Type', (asn.packages || '').split(' -')[0] || '—'],
      ['Despatch Address', asn.despatch_address || '—'],
      ['Delivery Address', asn.deliver_address || '—'],
      [],
      ['PACKAGE DETAILS'],
      ['Package #', 'Material Details', 'Quantity'],
      ...(asn.asnPackages || []).map(p => [p.packageNo, p.materialDetails, p.quantity]),
      [],
      ['LINE ITEMS'],
      ['PO Line', 'Material', 'Description', 'HSN Code', 'Qty', 'UOM', 'Batch Number', 'Warehouse', 'Plant', 'StorageLoc', 'BIN']
    ];

    const itemRows = (asn.lines || []).map(item => [
      item.lineNo,
      item.material_number || item.description,
      item.description,
      item.hsn,
      item.despatchQty,
      item.uom,
      item.batchNo,
      item.warehouse || asn.destination || '—',
      item.plant || '—',
      item.sloc || '—',
      item.bin || '—'
    ]);

    const wsData = [...headerData, ...itemRows];
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(wsData);

    XLSX.utils.book_append_sheet(wb, ws, "ASN Details");
    XLSX.writeFile(wb, `${asn.asn_number || 'ASN'}_details.xlsx`);
  };

  const handleDownloadCustomPDF = async () => {
    if (!asn) return;
    try {
      const doc = await generateAsnPdf(asn);
      if (doc) doc.save(`${asn.asn_number || 'ASN'}.pdf`);
    } catch (err) {
      console.error('Error generating PDF:', err);
      alert('Failed to generate PDF. Check console for details. Error: ' + err.message);
    }
  };

  const [showLabelPreview, setShowLabelPreview] = useState(false);

  if (loading) {
    return (
      <div className="d-flex justify-content-center align-items-center" style={{ height: '300px' }}>
        <div className="spinner-border text-success" role="status"></div>
      </div>
    );
  }

  if (error || !asn) {
    return (
      <div className="alert alert-danger m-4 text-start">
        <i className="fas fa-exclamation-triangle me-2"></i> {error || 'ASN not found.'}
        <button className="btn btn-link py-0" onClick={onBack}>Go Back</button>
      </div>
    );
  }

  return (
    <div className="container-fluid py-4 fade-in-slide">
      {/* Header and Back Action */}
      <div className="d-flex justify-content-between align-items-center mb-4">
        <div className="text-start">
          <div className="d-flex align-items-center gap-3">
            <h4 className="fw-bold text-uppercase mb-1" style={{ color: '#293383' }}>{asn.asn_number}</h4>
            <span className={`badge bg-soft-${asn.status_badge} text-${asn.status_badge} rounded-pill px-3 py-2 text-uppercase fw-bold`} style={{ fontSize: '10px' }}>
              ● {asn.status}
            </span>
          </div>
          <p className="text-muted mb-0 small">Linked Purchase Order: <span className="fw-bold text-primary">{asn.po_reference}</span></p>
        </div>
        <div className="d-flex gap-2">
          <Button variant="outline-green" className="fw-bold px-3" onClick={onBack}>
            ← Back to List
          </Button>
          <Button variant="success" className="fw-bold px-3" onClick={handleDownloadExcel}>
            <i className="fas fa-file-excel me-1"></i> Download Excel
          </Button>
          <Button variant="outline-green" className="fw-bold px-3" onClick={handleDownloadCustomPDF}>
            <i className="fas fa-download me-1"></i> Download PDF
          </Button>
          <Button variant="primary" className="fw-bold px-3" onClick={() => setShowLabelPreview(true)}>
            <i className="fas fa-tags me-1"></i> Labels
          </Button>
        </div>
      </div>

      {/* Label Preview Modal */}
      {showLabelPreview && (
        <div className="custom-modal-overlay" style={{ zIndex: 9999 }}>
          <div className="custom-modal-content" style={{ maxWidth: '800px', height: '80vh', display: 'flex', flexDirection: 'column' }}>
            <div className="custom-modal-header bg-light">
              <h5 className="custom-modal-title text-dark fw-bold">
                Preview: Labels - {asn.asn_number}
              </h5>
              <button className="custom-modal-close-btn" onClick={() => setShowLabelPreview(false)}>&times;</button>
            </div>
            <div className="custom-modal-body p-0" style={{ flex: 1 }}>
              <iframe
                src={`/plms/?print_asn=${encodeURIComponent(asn.asn_number)}&design_name=ASN`}
                style={{ width: '100%', height: '100%', border: 'none' }}
                title="Label Preview"
              />
            </div>
          </div>
        </div>
      )}

      {/* Archival / Rejection Banner */}
      {(asn.status === 'ARCHIVED' || asn.status === 'Archived' || asn.status_slug === 'archived' || asn.rejection_reason || asn.rejectionReason) && (
        <div className="alert alert-danger shadow-sm border-danger rounded-3 mb-4 p-3 text-start d-flex align-items-start gap-3">
          <div className="bg-danger text-white p-2 rounded-circle mt-1">
            <i className="fas fa-archive fs-5"></i>
          </div>
          <div className="flex-grow-1">
            <div className="d-flex align-items-center justify-content-between mb-1">
              <h6 className="fw-bold text-danger mb-0">Archived Consignment (Read-Only Audit Record)</h6>
              <span className="badge bg-danger-subtle text-danger border border-danger">ARCHIVED</span>
            </div>
            <p className="small text-muted mb-2">
              This ASN was rejected by the supervisor during gate verification and has been archived for compliance and audit trail purposes. The associated PO balance has been released to allow re-shipment.
            </p>
            {(asn.rejection_reason || asn.rejectionReason) && (
              <div className="bg-white p-2 rounded border small">
                <b>Rejection Reason / Supervisor Remarks:</b>
                <div className="text-danger mt-1 font-monospace">{asn.rejection_reason || asn.rejectionReason}</div>
              </div>
            )}
            <div className="d-flex gap-3 mt-2 text-muted small" style={{ fontSize: '11px' }}>
              {asn.archivedBy && <span>Archived By: <b>{asn.archivedBy}</b></span>}
              {asn.archivedAt && <span>Archived At: <b>{new Date(asn.archivedAt).toLocaleString('en-IN')}</b></span>}
            </div>
          </div>
        </div>
      )}

      {/* Overview stats */}
      <div className="row g-3 mb-4 text-start">
        <div className="col-md-3">
          <div className="card shadow-sm border-0 h-100">
            <div className="card-body p-3">
              <span className="text-muted text-uppercase fw-bold d-block mb-1" style={{ fontSize: '10px' }}>Despatch Date</span>
              <span className="fw-bold text-dark fs-5">{asn.despatch_date}</span>
            </div>
          </div>
        </div>
        <div className="col-md-3">
          <div className="card shadow-sm border-0 h-100">
            <div className="card-body p-3">
              <span className="text-muted text-uppercase fw-bold d-block mb-1" style={{ fontSize: '10px' }}>Expected Delivery</span>
              <span className="fw-bold text-dark fs-5">{asn.expected_delivery}</span>
            </div>
          </div>
        </div>
        <div className="col-md-3">
          <div className="card shadow-sm border-0 h-100">
            <div className="card-body p-3">
              <span className="text-muted text-uppercase fw-bold d-block mb-1" style={{ fontSize: '10px' }}>Carrier / Transport</span>
              <span className="fw-bold text-dark fs-5">{asn.carrier || '—'}</span>
            </div>
          </div>
        </div>
        <div className="col-md-3">
          <div className="card shadow-sm border-0 h-100">
            <div className="card-body p-3">
              <span className="text-muted text-uppercase fw-bold d-block mb-1" style={{ fontSize: '10px' }}>Gross Weight</span>
              <span className="fw-bold text-dark fs-5">{asn.gross_weight}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Details Blocks */}
      <div className="row g-4 text-start">
        <div className="col-lg-8">
          {/* Dispatch Details Card */}
          <div className="card border-0 shadow-sm mb-4" style={{ borderRadius: '12px' }}>
            <div className="card-header py-3 bg-white border-bottom d-flex align-items-center">
              <i className="fas fa-shipping-fast text-success me-2"></i>
              <h6 className="fw-bold mb-0 text-uppercase text-success" style={{ fontSize: '11px', letterSpacing: '1px' }}>Despatch & Carrier Details</h6>
            </div>
            <div className="card-body p-4">
              <div className="row g-3">
                <div className="col-md-4">
                  <span className="text-muted small d-block">Transport Mode</span>
                  <span className="fw-bold text-dark fs-12">{asn.transport_mode || 'Road'}</span>
                </div>
                {asn.forwarder_code && (
                  <div className="col-md-4">
                    <span className="text-muted small d-block">Freight Forwarder Code</span>
                    <span className="badge bg-primary-subtle text-primary fw-bold fs-12 px-2 py-1">
                      <i className="fas fa-shipping-fast me-1"></i> {asn.forwarder_code}
                    </span>
                  </div>
                )}
                {asn.bill_of_lading_number && (
                  <div className="col-md-4">
                    <span className="text-muted small d-block">Bill of Lading / AWB</span>
                    <span className="fw-bold text-dark fs-12">{asn.bill_of_lading_number}</span>
                  </div>
                )}
                {asn.port_of_loading && (
                  <div className="col-md-4">
                    <span className="text-muted small d-block">Port of Loading</span>
                    <span className="fw-bold text-dark fs-12">{asn.port_of_loading}</span>
                  </div>
                )}
                {asn.port_of_discharge && (
                  <div className="col-md-4">
                    <span className="text-muted small d-block">Port of Discharge</span>
                    <span className="fw-bold text-dark fs-12">{asn.port_of_discharge}</span>
                  </div>
                )}
                {asn.vessel_voyage && (
                  <div className="col-md-4">
                    <span className="text-muted small d-block">Vessel & Voyage / Flight</span>
                    <span className="fw-bold text-dark fs-12">{asn.vessel_voyage}</span>
                  </div>
                )}
                <div className="col-md-4">
                  <span className="text-muted small d-block">Vehicle Number</span>
                  <span className="fw-bold text-dark fs-12">{asn.vehicle_no || '—'}</span>
                </div>
                <div className="col-md-4">
                  <span className="text-muted small d-block">Invoice Date</span>
                  <span className="fw-bold text-dark fs-12">{asn.invoice_date || asn.invoiceDate || '—'}</span>
                </div>
                <div className="col-md-4">
                  <span className="text-muted small d-block">E-Way Bill Number</span>
                  <span className="fw-bold text-success fs-12">{asn.eway_bill || '—'}</span>
                </div>
                <div className="col-md-4">
                  <span className="text-muted small d-block">E-Way Bill Validity</span>
                  <span className="fw-bold text-dark fs-12">{asn.eway_validity || '—'}</span>
                </div>
                <div className="col-md-4">
                  <span className="text-muted small d-block">Packages Count & Packaging</span>
                  <span className="fw-bold text-dark fs-12">{asn.packages || '—'}</span>
                  {(asn.no_of_pallets > 0 || asn.no_of_cartons > 0 || asn.no_of_boxes > 0) && (
                    <div className="d-flex align-items-center gap-1 mt-1 flex-wrap">
                      {asn.no_of_pallets > 0 && (
                        <span className="badge bg-primary bg-opacity-10 text-primary border border-primary border-opacity-25" style={{ fontSize: '10px' }}>
                          <i className="fas fa-layer-group me-1"></i> {asn.no_of_pallets} Pallets
                        </span>
                      )}
                      {asn.no_of_cartons > 0 && (
                        <span className="badge bg-warning bg-opacity-10 text-dark border border-warning border-opacity-50" style={{ fontSize: '10px' }}>
                          <i className="fas fa-box-open me-1"></i> {asn.no_of_cartons} Cartons
                        </span>
                      )}
                      {asn.no_of_boxes > 0 && (
                        <span className="badge bg-info bg-opacity-10 text-info border border-info border-opacity-25" style={{ fontSize: '10px' }}>
                          <i className="fas fa-box me-1"></i> {asn.no_of_boxes} Boxes
                        </span>
                      )}
                    </div>
                  )}
                </div>
                <div className="col-md-6">
                  <span className="text-muted small d-block">Despatch Address</span>
                  <span className="fw-medium text-dark fs-12">{asn.despatch_address}</span>
                </div>
                <div className="col-md-6">
                  <span className="text-muted small d-block">Delivery Address</span>
                  <span className="fw-medium text-dark fs-12">{asn.deliver_address}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Line Items Table Card */}
          <div className="card border-0 shadow-sm mb-4" style={{ borderRadius: '12px', overflow: 'hidden' }}>
            <div className="card-header py-3 bg-white border-bottom">
              <h6 className="fw-bold mb-0 text-uppercase text-success" style={{ fontSize: '11px', letterSpacing: '1px' }}>Despatched Line Items</h6>
            </div>
            <div className="table-responsive">
              <table className="table table-hover align-middle mb-0 text-start" style={{ fontSize: '12px' }}>
                <thead className="bg-light text-muted text-uppercase fw-bold" style={{ fontSize: '10px' }}>
                  <tr>
                    <th className="ps-3 py-3">PO Line</th>
                    <th>Material Description</th>
                    <th>HSN Code</th>
                    <th className="text-end">Despatched Qty</th>
                    <th>UOM</th>
                    <th>Batch Number</th>
                    <th>Warehouse</th>
                    <th>Plant</th>
                    <th>Storage Location</th>
                    <th>BIN</th>
                  </tr>
                </thead>
                <tbody>
                  {asn.lines?.map((line) => (
                    <tr key={line.lineNo}>
                      <td className="ps-3 fw-bold">{line.lineNo}</td>
                      <td>{line.description}</td>
                      <td>{line.hsn}</td>
                      <td className="text-end fw-bold">{line.despatchedQty || line.despatchQty}</td>
                      <td className="fw-bold">{line.uom}</td>
                      <td>
                        {line.batchNo && line.batchNo !== '—' ? (
                          <span className="badge bg-primary bg-opacity-10 text-primary border border-primary border-opacity-25 px-2 py-1" style={{ fontFamily: 'monospace' }}>
                            {line.batchNo}
                          </span>
                        ) : (
                          <span className="text-muted">—</span>
                        )}
                      </td>
                      <td><span className="badge bg-light text-dark border">{line.warehouse || '—'}</span></td>
                      <td><span className="badge bg-light text-dark border">{line.plant || '—'}</span></td>
                      <td>{line.sloc || '—'}</td>
                      <td><span className="mono text-muted">{line.bin || '—'}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Handling Units / Nested Packages Card */}
          {asn.asnPackages && asn.asnPackages.length > 0 && (
            <div className="card border-0 shadow-sm mb-4" style={{ borderRadius: '12px', overflow: 'hidden' }}>
              <div className="card-header py-3 bg-white border-bottom d-flex align-items-center justify-content-between">
                <div className="d-flex align-items-center">
                  <i className="fas fa-boxes text-success me-2"></i>
                  <h6 className="fw-bold mb-0 text-uppercase text-success" style={{ fontSize: '11px', letterSpacing: '1px' }}>
                    Handling Units & Packaging Structure ({asn.asnPackages.length})
                  </h6>
                </div>
                {(asn.no_of_pallets > 0 || asn.no_of_cartons > 0 || asn.no_of_boxes > 0) && (
                  <div className="d-flex gap-2">
                    {asn.no_of_pallets > 0 && (
                      <span className="badge bg-primary bg-opacity-10 text-primary border border-primary border-opacity-25">
                        {asn.no_of_pallets} Pallets
                      </span>
                    )}
                    {asn.no_of_cartons > 0 && (
                      <span className="badge bg-warning bg-opacity-10 text-dark border border-warning border-opacity-50">
                        {asn.no_of_cartons} Cartons
                      </span>
                    )}
                    {asn.no_of_boxes > 0 && (
                      <span className="badge bg-info bg-opacity-10 text-info border border-info border-opacity-25">
                        {asn.no_of_boxes} Boxes
                      </span>
                    )}
                  </div>
                )}
              </div>
              <div className="table-responsive">
                <table className="table table-hover align-middle mb-0 text-start" style={{ fontSize: '12px' }}>
                  <thead className="bg-light text-muted text-uppercase fw-bold" style={{ fontSize: '10px' }}>
                    <tr>
                      <th className="ps-3 py-3" style={{ width: '60px' }}>#</th>
                      <th style={{ width: '120px' }}>Unit ID</th>
                      <th style={{ width: '110px' }}>Type</th>
                      <th style={{ width: '110px' }}>Parent Unit</th>
                      <th style={{ width: '130px' }}>Material</th>
                      <th>Contents / Details</th>
                      <th className="text-end" style={{ width: '100px' }}>Gross Wt</th>
                    </tr>
                  </thead>
                  <tbody>
                    {asn.asnPackages.map((pkg, idx) => (
                      <tr key={idx}>
                        <td className="ps-3 fw-bold">{pkg.packageNo || idx + 1}</td>
                        <td>
                          <span className="mono fw-bold" style={{ color: pkg.packType === 'pallet' ? 'var(--teal, #293383)' : '#b45309' }}>
                            {pkg.packId || `PKG-${idx + 1}`}
                          </span>
                        </td>
                        <td>
                          <span className={`badge ${pkg.packType === 'pallet' ? 'bg-primary bg-opacity-10 text-primary border border-primary border-opacity-25' : 'bg-light text-dark border'}`}>
                            {pkg.packType === 'pallet' ? 'Pallet' : 'Carton'}
                          </span>
                        </td>
                        <td>
                          {pkg.parentPackId ? (
                            <span className="badge bg-info bg-opacity-10 text-info border border-info border-opacity-25 mono">
                              On {pkg.parentPackId}
                            </span>
                          ) : (
                            <span className="badge bg-light text-muted border">Top Level / Loose</span>
                          )}
                        </td>
                        <td>
                          <span className="text-muted" style={{ fontSize: '11px' }}>
                            {pkg.packMaterial || 'Standard'}
                          </span>
                        </td>
                        <td>
                          <div style={{ fontSize: '11.5px' }}>
                            {pkg.materialDetails || '—'}
                          </div>
                        </td>
                        <td className="text-end fw-bold mono">
                          {pkg.grossWeight ? `${pkg.grossWeight} kg` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="col-lg-4">
          {/* Documents Card */}
          <div className="card border-0 shadow-sm" style={{ borderRadius: '12px' }}>
            <div className="card-header py-3 bg-white border-bottom">
              <h6 className="fw-bold mb-0 text-uppercase text-success" style={{ fontSize: '11px', letterSpacing: '1px' }}>Attachments & Verification</h6>
            </div>
            <div className="card-body p-3">
              <div className="d-flex flex-column gap-2">
                {asn.documents && asn.documents.filter(d => d.url || d.status === 'Uploaded').length > 0 ? (
                  asn.documents.filter(d => d.url || d.status === 'Uploaded').map((doc, idx) => (
                    <div key={idx} className="p-2 border rounded d-flex align-items-center justify-content-between">
                      <div>
                        <h6 className="fw-bold mb-0" style={{ fontSize: '11px' }}>{doc.name}</h6>
                        <span className="text-muted" style={{ fontSize: '10px' }}>{doc.file || doc.status}</span>
                      </div>
                      {doc.url ? (
                        <button
                          className="btn btn-outline-success btn-sm py-0 px-2 fw-bold"
                          style={{ fontSize: '10px' }}
                          onClick={() => {
                            const target = doc.url.startsWith('/') || doc.url.startsWith('http')
                              ? doc.url
                              : `/api/files/download/${encodeURIComponent(doc.url)}`;
                            window.open(target, '_blank');
                          }}
                        >
                          View
                        </button>
                      ) : null}
                    </div>
                  ))
                ) : (
                  <div className="text-muted small p-2">No documents uploaded</div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AsnDetail;
