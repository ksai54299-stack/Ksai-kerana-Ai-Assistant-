import { jsPDF } from 'jspdf';
import type { InvoicePayload } from '../types';

export const LANGUAGES = [
  { code: 'en', label: 'English', native: 'English', bcp47: 'en-IN' },
  { code: 'te', label: 'Telugu', native: 'తెలుగు', bcp47: 'te-IN' },
  { code: 'hi', label: 'Hindi', native: 'हिन्दी', bcp47: 'hi-IN' },
  { code: 'kn', label: 'Kannada', native: 'ಕನ್ನಡ', bcp47: 'kn-IN' },
  { code: 'ta', label: 'Tamil', native: 'தமிழ்', bcp47: 'ta-IN' },
  { code: 'ml', label: 'Malayalam', native: 'മലയാളം', bcp47: 'ml-IN' },
];

export function formatINR(amount: number | string | null | undefined): string {
  const num = Number(amount ?? 0);
  if (!Number.isFinite(num)) return '₹0.00';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatDateTime(value: string | Date): string {
  const d = new Date(value);
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDateShort(value: string | Date): string {
  const d = new Date(value);
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function downloadInvoicePdf(inv: InvoicePayload) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  let y = 50;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text(inv.shop.name, 48, y);
  y += 18;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`${inv.shop.location} | Ph: ${inv.shop.phone}`, 48, y);
  if (inv.shop.gstNumber) {
    y += 14;
    doc.text(`GSTIN: ${inv.shop.gstNumber}`, 48, y);
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('TAX INVOICE', 430, 50);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`No: ${inv.invoiceNumber}`, 430, 68);
  doc.text(`Date: ${formatDateTime(inv.issuedAt)}`, 430, 82);

  y += 28;
  doc.setDrawColor(210);
  doc.line(48, y, 548, y);
  y += 20;

  doc.setFont('helvetica', 'bold');
  doc.text(`Billed To: ${inv.customerName || 'Walk-in Customer'}`, 48, y);
  doc.text(
    `Payment: ${inv.paymentMethod.toUpperCase()} (${inv.paymentStatus.toUpperCase()})`,
    360,
    y
  );
  y += 24;

  // Table header
  doc.setFillColor(240, 245, 252);
  doc.rect(48, y - 14, 500, 22, 'F');
  doc.text('Item', 56, y);
  doc.text('Qty', 280, y, { align: 'right' });
  doc.text('Rate (INR)', 365, y, { align: 'right' });
  doc.text('Tax', 440, y, { align: 'right' });
  doc.text('Amount', 536, y, { align: 'right' });
  y += 20;

  doc.setFont('helvetica', 'normal');
  for (const item of inv.items) {
    doc.text(item.productName.slice(0, 36), 56, y);
    doc.text(String(item.quantity), 280, y, { align: 'right' });
    doc.text(item.unitPrice.toFixed(2), 365, y, { align: 'right' });
    doc.text(item.taxAmount.toFixed(2), 440, y, { align: 'right' });
    doc.text(item.lineTotal.toFixed(2), 536, y, { align: 'right' });
    y += 18;
    if (y > 740) {
      doc.addPage();
      y = 50;
    }
  }

  y += 8;
  doc.line(330, y, 548, y);
  y += 18;
  doc.text('Subtotal:', 360, y);
  doc.text(`INR ${inv.subtotal.toFixed(2)}`, 536, y, { align: 'right' });
  y += 16;
  doc.text('Discount:', 360, y);
  doc.text(`- INR ${inv.discountAmount.toFixed(2)}`, 536, y, { align: 'right' });
  y += 16;
  doc.text('GST / Tax:', 360, y);
  doc.text(`INR ${inv.taxAmount.toFixed(2)}`, 536, y, { align: 'right' });
  y += 18;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('Grand Total:', 360, y);
  doc.text(`INR ${inv.totalAmount.toFixed(2)}`, 536, y, { align: 'right' });
  y += 18;
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.text(`Paid Amount: INR ${inv.paidAmount.toFixed(2)}`, 360, y);

  y += 40;
  doc.setFontSize(9);
  doc.setTextColor(100);
  doc.text(inv.shop.footer || 'Powered by KSAI Voice Kirana AI Assistant', 48, y);

  doc.save(`${inv.invoiceNumber}.pdf`);
}

export function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const escape = (val: string | number) => {
    const s = String(val ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function downloadReportPdf(
  title: string,
  shopName: string,
  summaryLines: string[],
  headers: string[],
  rows: Array<Array<string | number>>
) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  let y = 48;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(`${shopName} — ${title}`, 44, y);
  y += 18;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Generated via KSAI Voice Kirana on ${formatDateTime(new Date())}`, 44, y);
  y += 22;

  for (const line of summaryLines) {
    doc.setFontSize(10);
    doc.text(line, 44, y);
    y += 15;
  }
  y += 10;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  const colWidth = 500 / Math.max(1, headers.length);
  headers.forEach((h, idx) => {
    doc.text(String(h).slice(0, 18), 44 + idx * colWidth, y);
  });
  y += 8;
  doc.line(44, y, 548, y);
  y += 14;

  doc.setFont('helvetica', 'normal');
  for (const row of rows.slice(0, 60)) {
    row.forEach((cell, idx) => {
      doc.text(String(cell ?? '').slice(0, 20), 44 + idx * colWidth, y);
    });
    y += 15;
    if (y > 760) {
      doc.addPage();
      y = 48;
    }
  }

  doc.save(`${title.toLowerCase().replace(/\s+/g, '_')}.pdf`);
}
