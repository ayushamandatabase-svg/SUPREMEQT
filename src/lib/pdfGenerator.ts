import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { amountInIndianWords, formatPdfCurrency } from './calculations';
import { formatDisplayDate, getWorkspaceId, WORKSPACE_META } from './constants';
import type {
  BusinessSettings,
  ProductImage,
  QuotationDraftItem,
  QuotationLayout,
  QuotationRecord,
} from '../types';

const DARK_INK: [number, number, number] = [29, 22, 24];
const MUTED_INK: [number, number, number] = [95, 84, 88];
const BORDER_GREY: [number, number, number] = [225, 219, 220];

export function buildQuotationPdf(params: {
  quotation: QuotationRecord;
  items: QuotationDraftItem[];
  settings: BusinessSettings;
  imagesById: Record<string, ProductImage>;
  layout: QuotationLayout;
}): jsPDF {
  const { quotation, items, settings, imagesById, layout } = params;
  const wsMeta = WORKSPACE_META[getWorkspaceId(quotation.workspaceId)];
  const ACCENT = wsMeta.rgb;
  const ACCENT_LIGHT = wsMeta.rgbLight;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 12;

  // Top brand strip
  doc.setFillColor(...ACCENT);
  doc.rect(0, 0, pageWidth, 4, 'F');

  let y = 11;

  // Optional logo on the left
  let textStartX = margin;
  if (settings.logoDataUrl && settings.logoDataUrl.startsWith('data:image/')) {
    try {
      doc.addImage(settings.logoDataUrl, 'JPEG', margin, y, 20, 20);
      textStartX = margin + 24;
    } catch {
      textStartX = margin;
    }
  }

  // Business Name & Address
  doc.setTextColor(...ACCENT);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text(settings.businessName || 'M D SALES CORPORATION', textStartX, y + 6);

  doc.setTextColor(...MUTED_INK);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  const addrLines = [settings.addressLine1, settings.addressLine2].filter(Boolean);
  addrLines.forEach((line, i) => {
    doc.text(line, textStartX, y + 11.5 + i * 4.2);
  });
  const phones = settings.phoneNumbers.filter(Boolean).join('  |  ');
  if (phones) {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...DARK_INK);
    doc.text(`Ph: ${phones}`, textStartX, y + 11.5 + addrLines.length * 4.2);
  }
  if (settings.gstin) {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...MUTED_INK);
    doc.text(`GSTIN: ${settings.gstin}`, textStartX, y + 16 + addrLines.length * 4.2);
  }

  // Right side: QUOTATION badge text
  doc.setTextColor(...ACCENT);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text('QUOTATION', pageWidth - margin, y + 6, { align: 'right' });

  doc.setFontSize(7.8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...ACCENT);
  doc.text(wsMeta.catalogueTitle.toUpperCase(), pageWidth - margin, y + 10.2, { align: 'right' });

  doc.setTextColor(...DARK_INK);
  doc.setFontSize(8.6);
  doc.setFont('helvetica', 'bold');
  doc.text(`No: ${quotation.quotationNumber}`, pageWidth - margin, y + 14.8, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.text(`Date: ${formatDisplayDate(quotation.quotationDate)}`, pageWidth - margin, y + 19, { align: 'right' });
  if (quotation.validity) {
    doc.text(`Validity: ${quotation.validity}`, pageWidth - margin, y + 23.2, { align: 'right' });
  }

  y = Math.max(y + 28, y + 22 + addrLines.length * 4);
  doc.setDrawColor(...ACCENT);
  doc.setLineWidth(0.5);
  doc.line(margin, y, pageWidth - margin, y);
  y += 5;

  // Customer Details Box
  doc.setFillColor(250, 248, 248);
  doc.setDrawColor(...BORDER_GREY);
  doc.setLineWidth(0.25);
  const custBoxH = quotation.customerAddress || quotation.reference ? 22 : 17;
  doc.roundedRect(margin, y, pageWidth - margin * 2, custBoxH, 1.5, 1.5, 'FD');

  doc.setTextColor(...MUTED_INK);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text('QUOTATION FOR', margin + 3.5, y + 5);

  doc.setTextColor(...DARK_INK);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(quotation.customerName || 'Valued Customer', margin + 3.5, y + 10.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...MUTED_INK);
  const custSubParts: string[] = [];
  if (quotation.customerMobile) custSubParts.push(`Mobile: ${quotation.customerMobile}`);
  if (quotation.customerGstin) custSubParts.push(`GSTIN: ${quotation.customerGstin}`);
  if (custSubParts.length > 0) {
    doc.text(custSubParts.join('   |   '), margin + 3.5, y + 15);
  }
  if (quotation.customerAddress) {
    doc.text(doc.splitTextToSize(quotation.customerAddress, 110)[0] || '', margin + 3.5, y + 19.3);
  }

  if (quotation.reference) {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...DARK_INK);
    doc.setFontSize(8);
    doc.text('Ref:', pageWidth - margin - 52, y + 10);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...MUTED_INK);
    doc.text(doc.splitTextToSize(quotation.reference, 48).slice(0, 2), pageWidth - margin - 44, y + 10);
  }

  y += custBoxH + 5;

  const isDetailed = layout === 'detailed';

  const rowImages: Record<number, string> = {};
  const tableBody = items.map((item, idx) => {
    const imgData = isDetailed && item.imageId ? imagesById[item.imageId]?.dataUrl : undefined;
    if (imgData && imgData.startsWith('data:image/')) {
      rowImages[idx] = imgData;
    }

    const nameBlock = [
      item.productName,
      [item.size ? `Size: ${item.size}` : '', item.brand ? item.brand : '', item.code ? `Code: ${item.code}` : '']
        .filter(Boolean)
        .join('  |  '),
    ]
      .filter(Boolean)
      .join('\n');

    const discText =
      item.effectiveDiscountPercent > 0
        ? `${item.effectiveDiscountPercent.toFixed(item.effectiveDiscountPercent % 1 === 0 ? 0 : 1)}%`
        : '-';

    if (isDetailed) {
      return [
        String(idx + 1),
        '',
        nameBlock,
        `${item.quantity} ${item.unit}`,
        formatPdfCurrency(item.baseRate).replace('Rs. ', ''),
        discText,
        formatPdfCurrency(item.finalRate).replace('Rs. ', ''),
        formatPdfCurrency(item.lineTotal).replace('Rs. ', ''),
      ];
    }
    return [
      String(idx + 1),
      nameBlock,
      `${item.quantity} ${item.unit}`,
      formatPdfCurrency(item.baseRate).replace('Rs. ', ''),
      discText,
      formatPdfCurrency(item.finalRate).replace('Rs. ', ''),
      formatPdfCurrency(item.lineTotal).replace('Rs. ', ''),
    ];
  });

  const head = isDetailed
    ? [['#', 'Img', 'Product Details', 'Qty', 'Rate (Rs.)', 'Disc', 'Net Rate', 'Amount (Rs.)']]
    : [['#', 'Product Details', 'Qty', 'Rate (Rs.)', 'Disc', 'Net Rate', 'Amount (Rs.)']];

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head,
    body: tableBody,
    theme: 'grid',
    headStyles: {
      fillColor: ACCENT,
      textColor: [255, 255, 255],
      fontSize: 8,
      fontStyle: 'bold',
      halign: 'left',
      cellPadding: 2.5,
    },
    styles: {
      fontSize: 7.8,
      textColor: DARK_INK,
      lineColor: BORDER_GREY,
      lineWidth: 0.2,
      valign: 'middle',
      cellPadding: isDetailed ? 2.5 : 2.3,
      minCellHeight: isDetailed ? 14 : 8,
    },
    alternateRowStyles: {
      fillColor: [252, 250, 250],
    },
    columnStyles: isDetailed
      ? {
          0: { cellWidth: 8, halign: 'center' },
          1: { cellWidth: 15, halign: 'center' },
          2: { cellWidth: 'auto' },
          3: { cellWidth: 19, halign: 'right' },
          4: { cellWidth: 20, halign: 'right' },
          5: { cellWidth: 13, halign: 'right' },
          6: { cellWidth: 20, halign: 'right' },
          7: { cellWidth: 24, halign: 'right', fontStyle: 'bold' },
        }
      : {
          0: { cellWidth: 8, halign: 'center' },
          1: { cellWidth: 'auto' },
          2: { cellWidth: 20, halign: 'right' },
          3: { cellWidth: 22, halign: 'right' },
          4: { cellWidth: 14, halign: 'right' },
          5: { cellWidth: 22, halign: 'right' },
          6: { cellWidth: 26, halign: 'right', fontStyle: 'bold' },
        },
    didDrawCell: (data) => {
      if (isDetailed && data.section === 'body' && data.column.index === 1) {
        const img = rowImages[data.row.index];
        if (img) {
          try {
            const pad = 1.4;
            const size = Math.min(data.cell.width - pad * 2, data.cell.height - pad * 2, 12);
            const imgX = data.cell.x + (data.cell.width - size) / 2;
            const imgY = data.cell.y + (data.cell.height - size) / 2;
            doc.addImage(img, 'JPEG', imgX, imgY, size, size);
          } catch {
            // Skip unreadable image silently
          }
        }
      }
    },
  });

  // @ts-expect-error jspdf-autotable attaches lastAutoTable
  const afterTableY: number = doc.lastAutoTable?.finalY ?? y + 40;
  let fy = afterTableY + 6;

  // Ensure enough space for Totals + Terms + Signature
  if (fy > pageHeight - 82) {
    doc.addPage();
    fy = 16;
  }

  // Left: Amount in words & Notes / Bank Details
  const leftW = 98;
  doc.setFontSize(8);
  doc.setTextColor(...MUTED_INK);
  doc.setFont('helvetica', 'bold');
  doc.text('AMOUNT IN WORDS', margin, fy + 4);
  doc.setTextColor(...DARK_INK);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const wordsLines = doc.splitTextToSize(amountInIndianWords(quotation.grandTotal), leftW);
  doc.text(wordsLines, margin, fy + 8.5);

  let leftY = fy + 9 + wordsLines.length * 4;
  if (quotation.gstApplicable) {
    doc.setFontSize(7.8);
    doc.setTextColor(...MUTED_INK);
    doc.text(
      `GST Mode: ${quotation.gstInclusive ? 'Inclusive' : 'Exclusive'} (${quotation.gstRate}% ${quotation.gstType === 'intra' ? 'CGST + SGST' : 'IGST'})`,
      margin,
      leftY + 3,
    );
    leftY += 6;
  } else {
    doc.setFontSize(7.8);
    doc.setTextColor(...MUTED_INK);
    doc.text('GST: Not Applicable', margin, leftY + 3);
    leftY += 6;
  }

  if (quotation.notes) {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...MUTED_INK);
    doc.setFontSize(7.5);
    doc.text('REMARKS', margin, leftY + 4);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...DARK_INK);
    doc.setFontSize(8);
    const noteLines = doc.splitTextToSize(quotation.notes, leftW).slice(0, 4);
    doc.text(noteLines, margin, leftY + 8);
    leftY += 9 + noteLines.length * 3.8;
  }

  if (settings.bankDetails) {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...MUTED_INK);
    doc.setFontSize(7.5);
    doc.text('BANK DETAILS', margin, leftY + 4);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...DARK_INK);
    doc.setFontSize(7.8);
    const bankLines = doc.splitTextToSize(settings.bankDetails, leftW).slice(0, 4);
    doc.text(bankLines, margin, leftY + 8);
  }

  // Right: Totals Table
  const totalsX = pageWidth - margin - 82;
  const totalsW = 82;
  const summaryRows: Array<[string, string, boolean?]> = [
    ['Total Items / Qty', `${quotation.itemCount} items / ${quotation.totalQuantity}`],
    ['Gross Amount', formatPdfCurrency(quotation.grossAmount)],
  ];
  if (quotation.categoryDiscountTotal > 0) {
    summaryRows.push(['Category Discount', `- ${formatPdfCurrency(quotation.categoryDiscountTotal)}`]);
  }
  if (quotation.individualDiscountTotal > 0) {
    summaryRows.push(['Individual Discount', `- ${formatPdfCurrency(quotation.individualDiscountTotal)}`]);
  }
  if (quotation.totalDiscount > 0) {
    summaryRows.push(['Total Discount', `- ${formatPdfCurrency(quotation.totalDiscount)}`]);
  }
  summaryRows.push(['Taxable Amount', formatPdfCurrency(quotation.taxableAmount)]);

  if (quotation.gstApplicable && quotation.totalGstAmount > 0) {
    if (quotation.gstType === 'intra') {
      summaryRows.push([`CGST (${quotation.gstRate / 2}%)`, formatPdfCurrency(quotation.cgstAmount)]);
      summaryRows.push([`SGST (${quotation.gstRate / 2}%)`, formatPdfCurrency(quotation.sgstAmount)]);
    } else {
      summaryRows.push([`IGST (${quotation.gstRate}%)`, formatPdfCurrency(quotation.igstAmount)]);
    }
  }

  let ty = fy;
  doc.setDrawColor(...BORDER_GREY);
  doc.setLineWidth(0.25);
  summaryRows.forEach(([label, val]) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.3);
    doc.setTextColor(...MUTED_INK);
    doc.text(label, totalsX + 2, ty + 4.5);
    doc.setTextColor(...DARK_INK);
    doc.setFont('helvetica', 'bold');
    doc.text(val, totalsX + totalsW - 2, ty + 4.5, { align: 'right' });
    doc.line(totalsX, ty + 6, totalsX + totalsW, ty + 6);
    ty += 6.2;
  });

  // Grand Total row
  doc.setFillColor(...ACCENT_LIGHT);
  doc.rect(totalsX, ty, totalsW, 9, 'F');
  doc.setDrawColor(...ACCENT);
  doc.setLineWidth(0.4);
  doc.rect(totalsX, ty, totalsW, 9, 'S');
  doc.setTextColor(...ACCENT);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('GRAND TOTAL', totalsX + 3, ty + 6);
  doc.text(formatPdfCurrency(quotation.grandTotal), totalsX + totalsW - 3, ty + 6, { align: 'right' });

  // Terms & Signature at bottom
  let bottomY = Math.max(ty + 18, leftY + 14);
  if (bottomY > pageHeight - 44) {
    doc.addPage();
    bottomY = 18;
  }

  doc.setDrawColor(...BORDER_GREY);
  doc.line(margin, bottomY, pageWidth - margin, bottomY);
  bottomY += 5;

  if (quotation.terms || settings.defaultTerms) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...MUTED_INK);
    doc.text('TERMS & CONDITIONS', margin, bottomY);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(...MUTED_INK);
    const termLines = doc.splitTextToSize(quotation.terms || settings.defaultTerms, 118).slice(0, 7);
    doc.text(termLines, margin, bottomY + 4.2);
  }

  // Signature block on right
  doc.setTextColor(...DARK_INK);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.text(`For ${settings.businessName || 'M D SALES CORPORATION'}`, pageWidth - margin, bottomY + 1, { align: 'right' });

  doc.setDrawColor(...BORDER_GREY);
  doc.line(pageWidth - margin - 52, bottomY + 19, pageWidth - margin, bottomY + 19);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(...MUTED_INK);
  doc.text('Authorized Signatory', pageWidth - margin, bottomY + 23.5, { align: 'right' });

  // Page footers
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFontSize(7.2);
    doc.setTextColor(130, 120, 123);
    doc.text(
      `${settings.businessName} · ${settings.addressLine1} · Page ${p} of ${totalPages}`,
      pageWidth / 2,
      pageHeight - 6,
      { align: 'center' },
    );
  }

  return doc;
}

export function getQuotationPdfFilename(quotationNumber: string): string {
  const safe = quotationNumber.replace(/[^a-zA-Z0-9_-]+/g, '-');
  return `Quotation-${safe || 'MD-Sales'}.pdf`;
}

export function buildWhatsAppSummaryMessage(
  quotation: QuotationRecord,
  settings: BusinessSettings,
): string {
  const wsMeta = WORKSPACE_META[getWorkspaceId(quotation.workspaceId)];
  const lines = [
    `*${settings.businessName || 'M D SALES CORPORATION'}* (${wsMeta.name})`,
    `Quotation No: ${quotation.quotationNumber}`,
    `Date: ${formatDisplayDate(quotation.quotationDate)}`,
    `Customer: ${quotation.customerName}`,
    `Items: ${quotation.itemCount} (Total Qty: ${quotation.totalQuantity})`,
    quotation.totalDiscount > 0 ? `Total Discount: Rs. ${quotation.totalDiscount.toFixed(2)}` : '',
    quotation.gstApplicable
      ? `GST (${quotation.gstRate}% ${quotation.gstInclusive ? 'Incl.' : 'Excl.'}): Rs. ${quotation.totalGstAmount.toFixed(2)}`
      : 'GST: Not Applicable',
    `*Grand Total: Rs. ${quotation.grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}*`,
    quotation.validity ? `Validity: ${quotation.validity}` : '',
    '',
    `Please find the detailed PDF quotation attached.`,
    `Contact: ${settings.phoneNumbers.filter(Boolean).join(', ')}`,
  ].filter(Boolean);
  return lines.join('\n');
}

export async function shareQuotationPdfNative(params: {
  quotation: QuotationRecord;
  items: QuotationDraftItem[];
  settings: BusinessSettings;
  imagesById: Record<string, ProductImage>;
  layout: QuotationLayout;
}): Promise<'shared' | 'downloaded'> {
  const doc = buildQuotationPdf(params);
  const filename = getQuotationPdfFilename(params.quotation.quotationNumber);
  const blob = doc.output('blob');
  const file = new File([blob], filename, { type: 'application/pdf' });
  const text = buildWhatsAppSummaryMessage(params.quotation, params.settings);

  if (typeof navigator !== 'undefined' && navigator.canShare && navigator.canShare({ files: [file] })) {
    await navigator.share({
      title: `Quotation ${params.quotation.quotationNumber}`,
      text,
      files: [file],
    });
    return 'shared';
  }

  doc.save(filename);
  return 'downloaded';
}

export function formatWhatsAppPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
  return digits;
}

export function openWhatsAppChat(quotation: QuotationRecord, settings: BusinessSettings): void {
  const phone = formatWhatsAppPhone(quotation.customerMobile);
  const text = encodeURIComponent(buildWhatsAppSummaryMessage(quotation, settings));
  const url = phone ? `https://wa.me/${phone}?text=${text}` : `https://wa.me/?text=${text}`;
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
