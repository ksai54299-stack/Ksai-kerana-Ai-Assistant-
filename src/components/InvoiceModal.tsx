import React from 'react';
import { Printer, Download, X } from 'lucide-react';
import { downloadInvoicePdf, formatDateTime, formatINR } from '../lib/format';
import type { InvoicePayload } from '../types';

interface InvoiceModalProps {
  invoice: InvoicePayload | null;
  onClose: () => void;
}

export const InvoiceModal: React.FC<InvoiceModalProps> = ({ invoice, onClose }) => {
  if (!invoice) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
      <div className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 print:hidden">
          <div>
            <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
              Digital Tax Invoice
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
              {invoice.invoiceNumber}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print
            </button>
            <button
              type="button"
              onClick={() => downloadInvoicePdf(invoice)}
              className="px-3 py-1.5 text-xs font-medium rounded-lg bg-[#0B1F3A] text-white hover:bg-[#132E53] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close invoice"
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-6 space-y-5 text-sm">
          <div className="flex flex-wrap justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div>
              <h4 className="text-xl font-bold text-[#0B1F3A] dark:text-white">
                {invoice.shop.name}
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {invoice.shop.location} · Ph: {invoice.shop.phone}
              </p>
              {invoice.shop.gstNumber && (
                <p className="text-xs font-mono text-slate-600 dark:text-slate-300 mt-0.5">
                  GSTIN: {invoice.shop.gstNumber}
                </p>
              )}
            </div>
            <div className="text-right">
              <div className="text-xs text-slate-500 dark:text-slate-400">Invoice Number</div>
              <div className="font-mono font-semibold text-slate-900 dark:text-white">
                {invoice.invoiceNumber}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {formatDateTime(invoice.issuedAt)}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
            <div>
              Customer: <strong className="text-slate-900 dark:text-white">{invoice.customerName}</strong>
            </div>
            <div>
              Payment: <strong className="uppercase text-slate-900 dark:text-white">{invoice.paymentMethod}</strong> · Status:{' '}
              <strong className="uppercase text-emerald-600 dark:text-emerald-400">
                {invoice.paymentStatus}
              </strong>
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <th className="py-2.5 px-3 font-medium">Product</th>
                  <th className="py-2.5 px-3 font-medium text-right">Qty</th>
                  <th className="py-2.5 px-3 font-medium text-right">Rate</th>
                  <th className="py-2.5 px-3 font-medium text-right">GST</th>
                  <th className="py-2.5 px-3 font-medium text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 tabular-nums">
                {invoice.items.map((item, idx) => (
                  <tr key={idx} className="text-xs">
                    <td className="py-2.5 px-3 font-medium text-slate-900 dark:text-white">
                      {item.productName}
                    </td>
                    <td className="py-2.5 px-3 text-right">{item.quantity}</td>
                    <td className="py-2.5 px-3 text-right">{formatINR(item.unitPrice)}</td>
                    <td className="py-2.5 px-3 text-right">{formatINR(item.taxAmount)}</td>
                    <td className="py-2.5 px-3 text-right font-medium text-slate-900 dark:text-white">
                      {formatINR(item.lineTotal)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex justify-end">
            <div className="w-64 space-y-1.5 text-xs tabular-nums">
              <div className="flex justify-between text-slate-600 dark:text-slate-400">
                <span>Subtotal</span>
                <span>{formatINR(invoice.subtotal)}</span>
              </div>
              <div className="flex justify-between text-slate-600 dark:text-slate-400">
                <span>Discount</span>
                <span>-{formatINR(invoice.discountAmount)}</span>
              </div>
              <div className="flex justify-between text-slate-600 dark:text-slate-400">
                <span>GST / Tax</span>
                <span>{formatINR(invoice.taxAmount)}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-slate-800 text-base font-bold text-slate-900 dark:text-white">
                <span>Grand Total</span>
                <span>{formatINR(invoice.totalAmount)}</span>
              </div>
              <div className="flex justify-between text-slate-500 dark:text-slate-400">
                <span>Paid Amount</span>
                <span>{formatINR(invoice.paidAmount)}</span>
              </div>
            </div>
          </div>

          <p className="text-center text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-200 dark:border-slate-800">
            {invoice.shop.footer}
          </p>
        </div>
      </div>
    </div>
  );
};
