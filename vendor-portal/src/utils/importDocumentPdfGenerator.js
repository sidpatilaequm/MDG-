import { jsPDF } from 'jspdf';
import 'jspdf-autotable';

/**
 * Generates a realistic, professional PDF document blob URL for import clearance shipping documents
 * (Commercial Invoice, Packing List, Bill of Lading, Certificate of Origin, Insurance Certificate)
 */
export function generateImportDocumentPdf(docType, shipment) {
  const s = shipment || {};
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const typeStr = (docType?.type || docType || 'Commercial Invoice').toUpperCase();

  // Colors
  const navy = [41, 51, 131];
  const darkGray = [51, 65, 85];
  const lightBg = [248, 250, 252];

  // Header Banner
  doc.setFillColor(...navy);
  doc.rect(0, 0, 210, 24, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.text('ANKIT AEROSPACE & DEFENSE — IMPORT CONSIGNMENT DOCKET', 14, 15);

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(`CONSIGNMENT: ${s.id || '000232'}   |   PO: ${s.poNo || '—'}   |   DATE: ${new Date().toLocaleDateString()}`, 14, 21);

  // Document Title
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...navy);
  doc.setFontSize(16);
  doc.text(typeStr.replace(/\*/g, '').trim(), 14, 34);

  // Two-column Shipper & Consignee Box
  doc.setDrawColor(226, 232, 240);
  doc.setFillColor(...lightBg);
  doc.roundedRect(14, 38, 88, 38, 2, 2, 'FD');
  doc.roundedRect(108, 38, 88, 38, 2, 2, 'FD');

  // Shipper / Exporter
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...darkGray);
  doc.text('SHIPPER / EXPORTER (OVERSEAS VENDOR):', 17, 43);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`${s.vendorName || 'TRI STAR METALS LLC'}`, 17, 48);
  doc.text(`Vendor Code: ${s.vendorId || '2200170'}`, 17, 53);
  doc.text(`Country of Origin: ${s.country || 'USA / Overseas'}`, 17, 58);
  doc.text(`Invoice Ref: ${s.invoiceNo || 'INV 8956228'}`, 17, 63);
  doc.text(`Invoice Date: ${s.invoiceDate || '2026-11-12'}`, 17, 68);

  // Consignee / Buyer
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('CONSIGNEE / IMPORTER (INDIA):', 111, 43);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text('ANKIT FASTENERS PRIVATE LIMITED', 111, 48);
  doc.text('Plant 2000, KIADB Aerospace SEZ', 111, 53);
  doc.text('Bengaluru, Karnataka 561203, India', 111, 58);
  doc.text(`Port of Discharge: ${s.portDischarge || 'Chennai Port (INMAA)'}`, 111, 63);
  doc.text(`IEC: 0792003881 | GSTIN: 29AABCA1234F1Z9`, 111, 68);

  // Shipment & Logistics Parameters Table
  const logisticsData = [
    [
      { content: 'Mode of Transport', styles: { fontStyle: 'bold' } }, s.mode || 'Sea Freight',
      { content: 'Bill of Lading / AWB #', styles: { fontStyle: 'bold' } }, s.billOfLadingNumber || s.transportDoc || 'BL-INTL-98562'
    ],
    [
      { content: 'Port of Loading', styles: { fontStyle: 'bold' } }, s.portLoading || 'Origin Sea/Air Terminal',
      { content: 'Port of Discharge (India)', styles: { fontStyle: 'bold' } }, s.portDischarge || 'Chennai Sea Port (INMAA)'
    ],
    [
      { content: 'Carrier / Vessel', styles: { fontStyle: 'bold' } }, s.carrier || 'Ocean Carrier Lines V.42',
      { content: 'Forwarder / CHA Code', styles: { fontStyle: 'bold' } }, s.forwarderCode || s.desk?.cha || '200117'
    ],
    [
      { content: 'Total Packages', styles: { fontStyle: 'bold' } }, `${s.packages || 1} Package(s)`,
      { content: 'Gross / Net Weight', styles: { fontStyle: 'bold' } }, `${s.grossKg || '12.00'} kg / ${s.netKg || '10.00'} kg`
    ]
  ];

  doc.autoTable({
    startY: 80,
    margin: { left: 14, right: 14 },
    body: logisticsData,
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 2, textColor: darkGray },
    columnStyles: {
      0: { cellWidth: 42, fillColor: [241, 245, 249] },
      1: { cellWidth: 50 },
      2: { cellWidth: 46, fillColor: [241, 245, 249] },
      3: { cellWidth: 44 }
    }
  });

  // Order Items Table
  const lines = (s.lines && s.lines.length > 0) ? s.lines : [
    { line: 10, part: 'R071A044RW1000005C', desc: 'A286,AMS5853,ROUND WIRE DIAMETER 10.00mm', hsCode: '72222019', origin: 'USA', qty: 250, unitPrice: 'USD 31.94', value: 'USD 7,986.24' }
  ];

  const tableRows = lines.map((l, idx) => [
    l.line || (idx + 1) * 10,
    l.part || '—',
    l.desc || '—',
    l.hsCode || '72222019',
    l.origin || s.country || 'USA',
    Number(l.qty || 0).toLocaleString(),
    l.unitPrice || '—',
    l.value || '—'
  ]);

  doc.autoTable({
    startY: doc.lastAutoTable.finalY + 6,
    margin: { left: 14, right: 14 },
    head: [['Line', 'Part / Material Number', 'Description', 'HS Code', 'Origin', 'Qty', 'Unit Price', 'Total Value']],
    body: tableRows,
    theme: 'striped',
    headStyles: { fillColor: navy, textColor: [255, 255, 255], fontSize: 8, fontStyle: 'bold' },
    styles: { fontSize: 8, cellPadding: 2.5, textColor: darkGray },
    columnStyles: {
      0: { cellWidth: 12, halign: 'center' },
      1: { cellWidth: 38 },
      2: { cellWidth: 48 },
      3: { cellWidth: 20 },
      4: { cellWidth: 16 },
      5: { cellWidth: 16, halign: 'right' },
      6: { cellWidth: 20, halign: 'right' },
      7: { cellWidth: 22, halign: 'right' }
    }
  });

  // Total Summary Box
  const finalY = doc.lastAutoTable.finalY + 4;
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(120, finalY, 76, 26, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text('Subtotal Value:', 124, finalY + 6);
  doc.text(`${s.currency || 'USD'} ${(s.totalValue || 7986.24).toLocaleString('en-US', { minimumFractionDigits: 2 })}`, 192, finalY + 6, { align: 'right' });

  doc.text('Freight & Transit Insurance:', 124, finalY + 12);
  doc.text('INCLUDED (CIF/CIP)', 192, finalY + 12, { align: 'right' });

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...navy);
  doc.text('Total Declared Value:', 124, finalY + 20);
  doc.text(`${s.currency || 'USD'} ${(s.totalValue || 7986.24).toLocaleString('en-US', { minimumFractionDigits: 2 })}`, 192, finalY + 20, { align: 'right' });

  // Verification & Regulatory Footnote
  const footerY = Math.max(finalY + 34, 250);
  doc.setDrawColor(226, 232, 240);
  doc.line(14, footerY, 196, footerY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('I/We hereby certify that the information contained in this shipping document is true and correct, and the contents of this consignment are as stated.', 14, footerY + 5);
  doc.text(`Customs Verification Status: Document verified against Purchase Order #${s.poNo || '—'} for clearance processing.`, 14, footerY + 9);

  // Signature Block
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...darkGray);
  doc.text('AUTHORIZED SIGNATORY & CUSTOMS LIAISON', 130, footerY + 20);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text('Ankit Aerospace / Tri Star Metals LLC', 130, footerY + 24);

  // Official Stamp watermark
  doc.setDrawColor(5, 150, 105);
  doc.setLineWidth(0.5);
  doc.roundedRect(14, footerY + 14, 55, 16, 2, 2, 'D');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(5, 150, 105);
  doc.text('CUSTOMS PRE-VERIFIED', 18, footerY + 21);
  doc.setFontSize(7);
  doc.text(`PORT: CHENNAI (INMAA) — OK`, 18, footerY + 26);

  const pdfBlob = doc.output('blob');
  return URL.createObjectURL(pdfBlob);
}

