import React, { useCallback, useEffect, useState } from 'react';
import { Building2, Info, Save } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useVoice } from '../context/VoiceContext';

export const ShopProfilePage: React.FC = () => {
  const { refreshProfile } = useAuth();
  const { reportError } = useVoice();

  const [shopName, setShopName] = useState('');
  const [location, setLocation] = useState('');
  const [shopType, setShopType] = useState('General Kirana & Provision Store');
  const [businessStartDate, setBusinessStartDate] = useState('');
  const [approxMonthlySales, setApproxMonthlySales] = useState('0');
  const [mainProductsSold, setMainProductsSold] = useState('');
  const [employeeCount, setEmployeeCount] = useState('1');
  const [businessGoals, setBusinessGoals] = useState('');
  const [typicalCustomers, setTypicalCustomers] = useState('');
  const [businessChallenges, setBusinessChallenges] = useState('');
  const [monthlyPurchasingBudget, setMonthlyPurchasingBudget] = useState('0');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  const loadProfile = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ shop: any; profile: any }>('/api/shop/business-profile');
      if (res.shop) {
        setShopName(res.shop.name || '');
        setLocation(res.shop.location || '');
      }
      if (res.profile) {
        setShopType(res.profile.shopType || 'General Kirana & Provision Store');
        setBusinessStartDate(res.profile.businessStartDate || '');
        setApproxMonthlySales(String(res.profile.approxMonthlySales ?? 0));
        setMainProductsSold(res.profile.mainProductsSold || '');
        setEmployeeCount(String(res.profile.employeeCount ?? 1));
        setBusinessGoals(res.profile.businessGoals || '');
        setTypicalCustomers(res.profile.typicalCustomers || '');
        setBusinessChallenges(res.profile.businessChallenges || '');
        setMonthlyPurchasingBudget(String(res.profile.monthlyPurchasingBudget ?? 0));
      }
    } catch (err) {
      reportError(err, 'shop_profile', loadProfile);
    } finally {
      setLoading(false);
    }
  }, [reportError]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage('');
    try {
      await apiRequest('/api/shop/business-profile', {
        method: 'PUT',
        body: JSON.stringify({
          shopName,
          location,
          shopType,
          businessStartDate,
          approxMonthlySales: Number(approxMonthlySales) || 0,
          mainProductsSold,
          employeeCount: Number(employeeCount) || 1,
          businessGoals,
          typicalCustomers,
          businessChallenges,
          monthlyPurchasingBudget: Number(monthlyPurchasingBudget) || 0,
        }),
      });
      await refreshProfile();
      setMessage('Shop business profile saved and linked to KSAI AI Business Intelligence.');
    } catch (err) {
      reportError(err, 'shop_profile_save');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-4xl h-64 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse" />
    );
  }

  return (
    <div className="max-w-4xl space-y-6">
      <div className="bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 rounded-xl p-4 flex items-start gap-3 text-xs text-sky-900 dark:text-sky-200">
        <Info className="w-4 h-4 shrink-0 mt-0.5 text-sky-600 dark:text-sky-400" />
        <div>
          <span className="font-semibold">Clear Data Separation:</span> Details entered here
          describe your shop background and goals so KSAI AI can tailor advice. They never alter or
          overwrite verified ledger totals computed from your actual POS sales, stock, and
          expenses.
        </div>
      </div>

      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex items-center gap-2.5 mb-5">
          <Building2 className="w-5 h-5 text-sky-600 dark:text-sky-400" />
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              My Shop Profile & Business Background
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Help KSAI understand your customers, product mix, staff size, and growth priorities.
            </p>
          </div>
        </div>

        {message && (
          <div className="mb-4 p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300">
            {message}
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Shop Name
              </label>
              <input
                type="text"
                required
                value={shopName}
                onChange={(e) => setShopName(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Shop Type
              </label>
              <input
                type="text"
                value={shopType}
                onChange={(e) => setShopType(e.target.value)}
                placeholder="General Kirana, Mini Supermarket, Provision Store..."
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Location (Optional)
              </label>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Neighborhood, City"
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Business Start Date
              </label>
              <input
                type="date"
                value={businessStartDate}
                onChange={(e) => setBusinessStartDate(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Number of Employees
              </label>
              <input
                type="number"
                min="0"
                max="500"
                value={employeeCount}
                onChange={(e) => setEmployeeCount(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Approximate Monthly Sales Baseline (INR)
              </label>
              <input
                type="number"
                min="0"
                value={approxMonthlySales}
                onChange={(e) => setApproxMonthlySales(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Monthly Purchasing Budget (INR)
              </label>
              <input
                type="number"
                min="0"
                value={monthlyPurchasingBudget}
                onChange={(e) => setMonthlyPurchasingBudget(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Main Products Sold
            </label>
            <input
              type="text"
              value={mainProductsSold}
              onChange={(e) => setMainProductsSold(e.target.value)}
              placeholder="Rice, pulses, cooking oils, dairy, snacks, beverages, household essentials"
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Typical Customer Types
              </label>
              <textarea
                rows={3}
                value={typicalCustomers}
                onChange={(e) => setTypicalCustomers(e.target.value)}
                placeholder="Neighborhood families, PG students, morning milk/bread walk-ins, monthly udhaar households"
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Business Goals
              </label>
              <textarea
                rows={3}
                value={businessGoals}
                onChange={(e) => setBusinessGoals(e.target.value)}
                placeholder="Grow monthly revenue by 20%, reduce expiry wastage, expand home delivery"
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Business Challenges
            </label>
            <textarea
              rows={2}
              value={businessChallenges}
              onChange={(e) => setBusinessChallenges(e.target.value)}
              placeholder="Delayed udhaar repayments, sudden wholesale price changes, evening rush billing"
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0B1F3A] hover:bg-[#132E53] dark:bg-sky-500 dark:text-slate-950 text-white text-xs font-semibold disabled:opacity-60 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Save Shop Business Profile'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
};
