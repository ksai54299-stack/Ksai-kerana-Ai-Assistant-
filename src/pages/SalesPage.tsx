import React, { useCallback, useEffect, useState } from 'react';
import { FileText, Plus, ShoppingCart, Trash2 } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatDateTime, formatINR } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { InvoiceModal } from '../components/InvoiceModal';
import type { CustomerRecord, InvoicePayload, ProductRecord, SaleRecord } from '../types';

interface CartLine {
  productId: number;
  name: string;
  unit: string;
  unitPrice: number;
  gstRate: number;
  maxQty: number;
  quantity: number;
}

export const SalesPage: React.FC = () => {
  const { shop, permissions } = useAuth();
  const [products, setProducts] = useState<ProductRecord[]>([]);
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [sales, setSales] = useState<SaleRecord[]>([]);

  const [cart, setCart] = useState<CartLine[]>([]);
  const [selectedProductId, setSelectedProductId] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [discountPercent, setDiscountPercent] = useState(0);
  const [applyGst, setApplyGst] = useState(shop?.gstEnabled ?? true);
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'upi' | 'card' | 'credit'>('cash');
  const [paidAmount, setPaidAmount] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [activeInvoice, setActiveInvoice] = useState<InvoicePayload | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [invRes, custRes, salesRes] = await Promise.all([
        apiRequest<{ products: ProductRecord[] }>('/api/products'),
        apiRequest<{ customers: CustomerRecord[] }>('/api/customers'),
        apiRequest<SaleRecord[]>('/api/sales'),
      ]);
      setProducts(invRes.products || []);
      setCustomers(custRes.customers || []);
      setSales(salesRes || []);
    } catch (err: any) {
      setError(err?.message || 'Unable to load POS data.');
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const addProductToCart = () => {
    const prod = products.find((p) => p.id === Number(selectedProductId));
    if (!prod) return;
    if (Number(prod.quantity) <= 0) {
      setError(`${prod.name} is out of stock.`);
      return;
    }
    setError('');
    setCart((prev) => {
      const existing = prev.find((c) => c.productId === prod.id);
      if (existing) {
        return prev.map((c) =>
          c.productId === prod.id
            ? { ...c, quantity: Math.min(c.maxQty, c.quantity + 1) }
            : c
        );
      }
      return [
        ...prev,
        {
          productId: prod.id,
          name: prod.name,
          unit: prod.unit,
          unitPrice: Number(prod.sellingPrice),
          gstRate: Number(prod.gstRate),
          maxQty: Number(prod.quantity),
          quantity: 1,
        },
      ];
    });
  };

  const subtotal = cart.reduce((acc, c) => acc + c.unitPrice * c.quantity, 0);
  const maxDisc = permissions?.maxDiscountPercent ?? 100;
  const clampedDisc = Math.max(0, Math.min(discountPercent, maxDisc));
  const discountAmount = (subtotal * clampedDisc) / 100;
  const taxAmount = applyGst
    ? cart.reduce((acc, c) => acc + ((c.unitPrice * c.quantity) * c.gstRate) / 100, 0)
    : 0;
  const estimatedTotal = Math.max(0, subtotal - discountAmount + taxAmount);

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.length === 0) {
      setError('Add at least one product to create a bill.');
      return;
    }
    if (paymentMethod === 'credit' && !selectedCustomerId) {
      setError('Select a customer for credit billing.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const res = await apiRequest<{ invoice: { payload: InvoicePayload } }>('/api/sales', {
        method: 'POST',
        body: JSON.stringify({
          idempotencyKey,
          customerId: selectedCustomerId ? Number(selectedCustomerId) : null,
          items: cart.map((c) => ({ productId: c.productId, quantity: c.quantity })),
          discountPercent: clampedDisc,
          applyGst,
          paymentMethod,
          paidAmount: paymentMethod === 'credit' ? Number(paidAmount || 0) : estimatedTotal,
        }),
      });
      setCart([]);
      setDiscountPercent(0);
      setPaidAmount('');
      setIdempotencyKey(crypto.randomUUID());
      if (res.invoice?.payload) {
        setActiveInvoice(res.invoice.payload);
      }
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Failed to finalize sale.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {error && (
        <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* POS Billing Builder */}
        <form
          onSubmit={handleCheckout}
          className="lg:col-span-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <ShoppingCart className="w-4 h-4 text-sky-600" />
              <span>New Counter Bill</span>
            </h2>
            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={applyGst}
                onChange={(e) => setApplyGst(e.target.checked)}
              />
              Apply GST
            </label>
          </div>

          <div className="flex flex-wrap gap-2">
            <select
              value={selectedProductId}
              onChange={(e) => setSelectedProductId(e.target.value)}
              className="flex-1 min-w-[200px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            >
              <option value="">Select product to add...</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} — {formatINR(p.sellingPrice)} ({p.quantity} {p.unit} left)
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={addProductToCart}
              className="px-4 py-2 rounded-lg bg-[#0B1F3A] text-white dark:bg-sky-500 dark:text-slate-950 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Item
            </button>
          </div>

          <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
            {cart.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                Select products above to build an invoice.
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2.5 px-3 font-medium">Item</th>
                    <th className="py-2.5 px-3 font-medium text-right">Qty</th>
                    <th className="py-2.5 px-3 font-medium text-right">Price</th>
                    <th className="py-2.5 px-3 font-medium text-right">Total</th>
                    <th className="py-2.5 px-3 font-medium text-right" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 tabular-nums">
                  {cart.map((line) => (
                    <tr key={line.productId}>
                      <td className="py-2.5 px-3 font-medium">
                        {line.name}
                        <span className="block text-[11px] text-slate-400">
                          Avail: {line.maxQty} {line.unit} · GST {line.gstRate}%
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <input
                          type="number"
                          min="0.1"
                          step="0.1"
                          max={line.maxQty}
                          value={line.quantity}
                          onChange={(e) => {
                            const val = Math.min(line.maxQty, Math.max(0.1, Number(e.target.value)));
                            setCart((prev) =>
                              prev.map((c) =>
                                c.productId === line.productId ? { ...c, quantity: val } : c
                              )
                            );
                          }}
                          className="w-16 px-2 py-1 text-right rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                      </td>
                      <td className="py-2.5 px-3 text-right">{formatINR(line.unitPrice)}</td>
                      <td className="py-2.5 px-3 text-right font-semibold">
                        {formatINR(line.unitPrice * line.quantity)}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            setCart((prev) => prev.filter((c) => c.productId !== line.productId))
                          }
                          className="text-red-500 p-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block font-medium mb-1">Customer (Optional / Required for Credit)</label>
              <select
                value={selectedCustomerId}
                onChange={(e) => setSelectedCustomerId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="">Walk-in Customer</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.mobile})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">
                Discount % (Max {maxDisc}%)
              </label>
              <input
                type="number"
                min="0"
                max={maxDisc}
                step="0.5"
                value={discountPercent}
                onChange={(e) => setDiscountPercent(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Payment Method</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as any)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
                <option value="card">Card</option>
                <option value="credit">Credit (Udhaar)</option>
              </select>
            </div>
          </div>

          {paymentMethod === 'credit' && (
            <div className="text-xs">
              <label className="block font-medium mb-1">Advance Paid Now (₹)</label>
              <input
                type="number"
                min="0"
                max={estimatedTotal}
                step="0.01"
                value={paidAmount}
                onChange={(e) => setPaidAmount(e.target.value)}
                placeholder="0.00 for full credit"
                className="w-48 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          )}

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-0.5 text-xs tabular-nums">
              <div className="text-slate-500">
                Subtotal {formatINR(subtotal)} · Discount -{formatINR(discountAmount)} · Tax{' '}
                {formatINR(taxAmount)}
              </div>
              <div className="text-xl font-bold text-slate-900 dark:text-white">
                Total: {formatINR(estimatedTotal)}
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting || cart.length === 0}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'Generating Invoice...' : 'Confirm & Generate Invoice'}
            </button>
          </div>
        </form>

        {/* Recent Sales & Invoices */}
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h2 className="text-base font-bold text-slate-900 dark:text-white mb-4">
            Recent Invoices
          </h2>
          <div className="space-y-3 max-h-[540px] overflow-y-auto pr-1">
            {sales.length === 0 ? (
              <p className="text-xs text-slate-500 py-8 text-center">No invoices issued yet.</p>
            ) : (
              sales.map((s) => (
                <div
                  key={s.id}
                  className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-mono font-semibold text-slate-900 dark:text-white">
                      {s.invoiceNumber}
                    </div>
                    <div className="text-slate-500 mt-0.5">
                      {formatDateTime(s.saleDate)} · {s.paymentMethod.toUpperCase()} ·{' '}
                      {s.paymentStatus}
                    </div>
                  </div>
                  <div className="text-right shrink-0 space-y-1">
                    <div className="font-bold tabular-nums">{formatINR(s.totalAmount)}</div>
                    {s.invoice?.payload && (
                      <button
                        type="button"
                        onClick={() => setActiveInvoice(s.invoice!.payload)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
                      >
                        <FileText className="w-3 h-3" />
                        Invoice
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      <InvoiceModal invoice={activeInvoice} onClose={() => setActiveInvoice(null)} />
    </div>
  );
};
