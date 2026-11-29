import React, { useCallback, useEffect, useState } from 'react';
import { CreditCard, Edit2, History, Plus, Search, Users } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatDateTime, formatINR } from '../lib/format';
import type { CustomerRecord, SaleRecord } from '../types';

interface PaymentRecord {
  id: number;
  customerId: number;
  amount: string;
  paymentMethod: string;
  note: string | null;
  paidAt: string;
}

export const CustomersPage: React.FC = () => {
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [sales, setSales] = useState<SaleRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [onlyPending, setOnlyPending] = useState(false);

  const [showAddEdit, setShowAddEdit] = useState(false);
  const [editing, setEditing] = useState<CustomerRecord | null>(null);
  const [form, setForm] = useState({ name: '', mobile: '', address: '', pendingBalance: '0' });

  const [payTarget, setPayTarget] = useState<CustomerRecord | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('cash');
  const [payNote, setPayNote] = useState('');

  const [historyTarget, setHistoryTarget] = useState<CustomerRecord | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{
        customers: CustomerRecord[];
        payments: PaymentRecord[];
        sales: SaleRecord[];
      }>('/api/customers');
      setCustomers(res.customers || []);
      setPayments(res.payments || []);
      setSales(res.sales || []);
    } catch (err: any) {
      setError(err?.message || 'Failed to load customers.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filtered = customers.filter((c) => {
    if (onlyPending && Number(c.pendingBalance) <= 0) return false;
    const q = search.trim().toLowerCase();
    return !q || c.name.toLowerCase().includes(q) || c.mobile.includes(q);
  });

  const totalPending = customers.reduce((acc, c) => acc + Number(c.pendingBalance), 0);
  const totalSales = customers.reduce((acc, c) => acc + Number(c.totalPurchases), 0);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      if (editing) {
        await apiRequest(`/api/customers/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(form),
        });
      } else {
        await apiRequest('/api/customers', {
          method: 'POST',
          body: JSON.stringify(form),
        });
      }
      setShowAddEdit(false);
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Failed to save customer.');
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    setError('');
    try {
      await apiRequest(`/api/customers/${payTarget.id}/payments`, {
        method: 'POST',
        body: JSON.stringify({
          amount: Number(payAmount),
          paymentMethod: payMethod,
          note: payNote,
        }),
      });
      setPayTarget(null);
      setPayAmount('');
      setPayNote('');
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Failed to record payment.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500">Total Registered Customers</div>
          <div className="mt-1 text-xl font-bold tabular-nums">{customers.length}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500">Total Customer Purchases</div>
          <div className="mt-1 text-xl font-bold tabular-nums">{formatINR(totalSales)}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500">Pending Udhaar / Credit</div>
          <div className="mt-1 text-xl font-bold tabular-nums text-amber-600 dark:text-amber-400">
            {formatINR(totalPending)}
          </div>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name or mobile..."
              className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={onlyPending}
              onChange={(e) => setOnlyPending(e.target.checked)}
            />
            Pending payments only
          </label>
        </div>

        <button
          type="button"
          onClick={() => {
            setEditing(null);
            setForm({ name: '', mobile: '', address: '', pendingBalance: '0' });
            setShowAddEdit(true);
          }}
          className="px-4 py-2 rounded-lg bg-[#0B1F3A] text-white dark:bg-sky-500 dark:text-slate-950 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Customer
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-xs text-slate-500">Loading customers...</div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500 flex flex-col items-center gap-2">
            <Users className="w-5 h-5 text-slate-400" />
            <span>No customers match your filter.</span>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-3 px-4 font-medium">Customer</th>
                  <th className="py-3 px-4 font-medium">Mobile</th>
                  <th className="py-3 px-4 font-medium">Address</th>
                  <th className="py-3 px-4 font-medium text-right">Total Purchases</th>
                  <th className="py-3 px-4 font-medium text-right">Pending Balance</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 tabular-nums">
                {filtered.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white">
                      {c.name}
                    </td>
                    <td className="py-3 px-4 font-mono">{c.mobile}</td>
                    <td className="py-3 px-4 text-slate-500">{c.address || '—'}</td>
                    <td className="py-3 px-4 text-right">{formatINR(c.totalPurchases)}</td>
                    <td
                      className={`py-3 px-4 text-right font-semibold ${
                        Number(c.pendingBalance) > 0
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {formatINR(c.pendingBalance)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setPayTarget(c);
                            setPayAmount(c.pendingBalance);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                        >
                          <CreditCard className="w-3 h-3" />
                          Collect
                        </button>
                        <button
                          type="button"
                          onClick={() => setHistoryTarget(c)}
                          title="Purchase & payment history"
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
                        >
                          <History className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditing(c);
                            setForm({
                              name: c.name,
                              mobile: c.mobile,
                              address: c.address || '',
                              pendingBalance: c.pendingBalance,
                            });
                            setShowAddEdit(true);
                          }}
                          title="Edit customer"
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add/Edit Customer Modal */}
      {showAddEdit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <form
            onSubmit={handleSave}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 text-xs"
          >
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {editing ? 'Edit Customer' : 'Add New Customer'}
            </h3>
            <div>
              <label className="block font-medium mb-1">Customer Name</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Mobile Number</label>
              <input
                type="tel"
                required
                value={form.mobile}
                onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Address</label>
              <input
                type="text"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            {!editing && (
              <div>
                <label className="block font-medium mb-1">Opening Pending Credit (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.pendingBalance}
                  onChange={(e) => setForm({ ...form, pendingBalance: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddEdit(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-[#0B1F3A] text-white font-semibold cursor-pointer"
              >
                Save Customer
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Collect Payment Modal */}
      {payTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <form
            onSubmit={handleRecordPayment}
            className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 text-xs"
          >
            <h3 className="text-base font-bold">Record Payment · {payTarget.name}</h3>
            <p className="text-slate-500">
              Current pending balance: <strong>{formatINR(payTarget.pendingBalance)}</strong>
            </p>
            <div>
              <label className="block font-medium mb-1">Amount Received (₹)</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Method</label>
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
                <option value="card">Card</option>
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Note</label>
              <input
                type="text"
                value={payNote}
                onChange={(e) => setPayNote(e.target.value)}
                placeholder="Optional note"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold cursor-pointer"
              >
                Save Payment
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Customer Purchase & Payment History Modal */}
      {historyTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 max-h-[85vh] overflow-y-auto text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">
                Account History · {historyTarget.name}
              </h3>
              <button
                type="button"
                onClick={() => setHistoryTarget(null)}
                className="px-3 py-1 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer"
              >
                Close
              </button>
            </div>

            <div>
              <div className="font-semibold mb-2">Payments Recorded</div>
              <div className="space-y-1.5">
                {payments.filter((p) => p.customerId === historyTarget.id).length === 0 ? (
                  <p className="text-slate-500">No payments recorded yet.</p>
                ) : (
                  payments
                    .filter((p) => p.customerId === historyTarget.id)
                    .map((p) => (
                      <div
                        key={p.id}
                        className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800 tabular-nums"
                      >
                        <span>
                          {formatDateTime(p.paidAt)} · {p.paymentMethod.toUpperCase()}
                          {p.note ? ` (${p.note})` : ''}
                        </span>
                        <span className="font-semibold text-emerald-600">
                          {formatINR(p.amount)}
                        </span>
                      </div>
                    ))
                )}
              </div>
            </div>

            <div>
              <div className="font-semibold mb-2">Sales Invoices</div>
              <div className="space-y-1.5">
                {sales.filter((s) => s.customerId === historyTarget.id).length === 0 ? (
                  <p className="text-slate-500">No invoices linked to this customer.</p>
                ) : (
                  sales
                    .filter((s) => s.customerId === historyTarget.id)
                    .map((s) => (
                      <div
                        key={s.id}
                        className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800 tabular-nums"
                      >
                        <span>
                          <span className="font-mono">{s.invoiceNumber}</span> ·{' '}
                          {formatDateTime(s.saleDate)}
                        </span>
                        <span className="font-semibold">
                          {formatINR(s.totalAmount)} ({s.paymentStatus})
                        </span>
                      </div>
                    ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
