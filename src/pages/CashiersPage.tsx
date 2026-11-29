import React, { useCallback, useEffect, useState } from 'react';
import { Plus, UserCheck, UserX } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatDateTime, formatINR } from '../lib/format';
import type { CashierPermissions } from '../types';

interface CashierMember {
  memberId: number;
  userId: number;
  fullName: string;
  email: string;
  mobile: string | null;
  role: string;
  permissions: CashierPermissions;
  isActive: boolean;
  lastLoginAt: string | null;
}

interface CashierActivityItem {
  id: number;
  cashierUserId: number;
  actionType: string;
  summary: string;
  amount: string | null;
  createdAt: string;
}

export const CashiersPage: React.FC = () => {
  const [members, setMembers] = useState<CashierMember[]>([]);
  const [activity, setActivity] = useState<CashierActivityItem[]>([]);
  const [salesByCashier, setSalesByCashier] = useState<
    Array<{ cashierUserId: number; count: number; total: string }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    mobile: '',
    password: '',
    permissions: {
      canManageInventory: false,
      canCreateSales: true,
      canViewReports: false,
      canManageExpenses: false,
      canManageCustomers: true,
      maxDiscountPercent: 10,
    } as CashierPermissions,
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{
        members: CashierMember[];
        activity: CashierActivityItem[];
        salesByCashier: Array<{ cashierUserId: number; count: number; total: string }>;
      }>('/api/cashiers');
      setMembers(res.members || []);
      setActivity(res.activity || []);
      setSalesByCashier(res.salesByCashier || []);
    } catch (err: any) {
      setError(err?.message || 'Unable to load cashier team.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleAddCashier = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/api/cashiers', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      setShowAdd(false);
      setForm({
        fullName: '',
        email: '',
        mobile: '',
        password: '',
        permissions: {
          canManageInventory: false,
          canCreateSales: true,
          canViewReports: false,
          canManageExpenses: false,
          canManageCustomers: true,
          maxDiscountPercent: 10,
        },
      });
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Failed to add cashier.');
    }
  };

  const toggleActive = async (m: CashierMember) => {
    try {
      await apiRequest(`/api/cashiers/${m.memberId}`, {
        method: 'PUT',
        body: JSON.stringify({ isActive: !m.isActive }),
      });
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Failed to update status.');
    }
  };

  const togglePerm = async (
    m: CashierMember,
    key: keyof Omit<CashierPermissions, 'maxDiscountPercent'>
  ) => {
    try {
      await apiRequest(`/api/cashiers/${m.memberId}`, {
        method: 'PUT',
        body: JSON.stringify({
          permissions: { ...m.permissions, [key]: !m.permissions[key] },
        }),
      });
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Failed to update permission.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Shop Cashiers & Role Permissions
          </h2>
          <p className="text-xs text-slate-500">
            Create cashier assistant logins scoped strictly to your store.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd(true)}
          className="px-4 py-2 rounded-lg bg-[#0B1F3A] text-white dark:bg-sky-500 dark:text-slate-950 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Cashier
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <h3 className="text-sm font-bold">Authorized Team Members</h3>

          {loading ? (
            <p className="text-xs text-slate-500">Loading cashiers...</p>
          ) : (
            <div className="space-y-4">
              {members.map((m) => {
                const stat = salesByCashier.find((s) => s.cashierUserId === m.userId);
                return (
                  <div
                    key={m.memberId}
                    className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-semibold text-sm text-slate-900 dark:text-white">
                          {m.fullName}
                        </div>
                        <div className="text-slate-500">
                          {m.email} · {m.role === 'shop_owner' ? 'Shop Owner' : 'Cashier Assistant'} ·{' '}
                          {m.isActive ? 'Active' : 'Suspended'}
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="text-right tabular-nums">
                          <div className="font-semibold">{formatINR(stat?.total || 0)}</div>
                          <div className="text-[11px] text-slate-400">
                            {stat?.count || 0} bills handled
                          </div>
                        </div>
                        {m.role !== 'shop_owner' && (
                          <button
                            type="button"
                            onClick={() => toggleActive(m)}
                            className={`px-3 py-1.5 rounded-lg font-medium flex items-center gap-1 cursor-pointer ${
                              m.isActive
                                ? 'border border-amber-300 text-amber-700 dark:text-amber-400'
                                : 'bg-emerald-600 text-white'
                            }`}
                          >
                            {m.isActive ? (
                              <>
                                <UserX className="w-3.5 h-3.5" /> Disable
                              </>
                            ) : (
                              <>
                                <UserCheck className="w-3.5 h-3.5" /> Enable
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </div>

                    {m.role !== 'shop_owner' && (
                      <div className="flex flex-wrap gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                        {(
                          [
                            ['canCreateSales', 'Create Sales'],
                            ['canManageInventory', 'Manage Inventory'],
                            ['canManageCustomers', 'Manage Customers'],
                            ['canManageExpenses', 'Log Expenses'],
                            ['canViewReports', 'View Reports'],
                          ] as const
                        ).map(([key, label]) => (
                          <label key={key} className="flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={m.permissions[key]}
                              onChange={() => togglePerm(m, key)}
                            />
                            <span>{label}</span>
                          </label>
                        ))}
                        <span className="text-slate-400">
                          · Max discount {m.permissions.maxDiscountPercent}%
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Cashier Activity Feed */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h3 className="text-sm font-bold mb-4">Cashier Activity Audit</h3>
          <div className="space-y-3 max-h-[500px] overflow-y-auto text-xs">
            {activity.length === 0 ? (
              <p className="text-slate-500 py-8 text-center">No cashier activity logged yet.</p>
            ) : (
              activity.map((a) => (
                <div
                  key={a.id}
                  className="py-2 border-b border-slate-100 dark:border-slate-800 last:border-b-0"
                >
                  <div className="flex justify-between font-medium">
                    <span>{a.summary}</span>
                    {a.amount && <span className="tabular-nums">{formatINR(a.amount)}</span>}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    {a.actionType} · {formatDateTime(a.createdAt)}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <form
            onSubmit={handleAddCashier}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-3.5 text-xs"
          >
            <h3 className="text-base font-bold">Add Cashier Assistant</h3>
            <div>
              <label className="block font-medium mb-1">Full Name</label>
              <input
                type="text"
                required
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Email</label>
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium mb-1">Mobile</label>
                <input
                  type="tel"
                  value={form.mobile}
                  onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Password (min 8 chars)</label>
                <input
                  type="password"
                  required
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>
            <div>
              <label className="block font-medium mb-1">Max Discount Allowed (%)</label>
              <input
                type="number"
                min="0"
                max="50"
                value={form.permissions.maxDiscountPercent}
                onChange={(e) =>
                  setForm({
                    ...form,
                    permissions: {
                      ...form.permissions,
                      maxDiscountPercent: Number(e.target.value),
                    },
                  })
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-[#0B1F3A] text-white font-semibold cursor-pointer"
              >
                Create Cashier
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
