import React, { useCallback, useEffect, useState } from 'react';
import { Download, FileText, Search } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import {
  downloadCsv,
  downloadReportPdf,
  formatDateShort,
  formatDateTime,
  formatINR,
} from '../lib/format';
import type { CustomerRecord, ExpenseRecord, ProductRecord, SaleRecord } from '../types';

interface ReportsResponse {
  pnl: {
    totalSales: number;
    totalTax: number;
    cogs: number;
    grossProfit: number;
    totalExpenses: number;
    netProfit: number;
  };
  sales: SaleRecord[];
  expenses: ExpenseRecord[];
  inventory: ProductRecord[];
  customers: CustomerRecord[];
}

export const ReportsPage: React.FC = () => {
  const { shop } = useAuth();
  const [from, setFrom] = useState(() => new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10));
  const [to, setTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [reportTab, setReportTab] = useState<'sales' | 'pnl' | 'inventory' | 'credit' | 'expenses'>(
    'sales'
  );
  const [search, setSearch] = useState('');
  const [data, setData] = useState<ReportsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<ReportsResponse>(
        `/api/reports?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`
      );
      setData(res);
    } catch (err: any) {
      setError(err?.message || 'Unable to load financial reports right now.');
    } finally {
      setLoading(false);
    }
  }, [from, to]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const handleExportCsv = () => {
    if (!data) return;
    if (reportTab === 'sales' || reportTab === 'pnl') {
      downloadCsv(
        `ksai_sales_report_${from}_to_${to}.csv`,
        ['Invoice', 'Date', 'Method', 'Status', 'Tax (INR)', 'Total (INR)'],
        data.sales.map((s) => [
          s.invoiceNumber,
          formatDateTime(s.saleDate),
          s.paymentMethod,
          s.paymentStatus,
          s.taxAmount,
          s.totalAmount,
        ])
      );
    } else if (reportTab === 'inventory') {
      downloadCsv(
        'ksai_inventory_report.csv',
        ['Name', 'SKU', 'Category', 'Quantity', 'Unit', 'Purchase Price', 'Selling Price'],
        data.inventory.map((p) => [
          p.name,
          p.sku,
          p.categoryName,
          p.quantity,
          p.unit,
          p.purchasePrice,
          p.sellingPrice,
        ])
      );
    } else if (reportTab === 'credit') {
      downloadCsv(
        'ksai_customer_credit_report.csv',
        ['Customer', 'Mobile', 'Total Purchases', 'Pending Balance'],
        data.customers.map((c) => [c.name, c.mobile, c.totalPurchases, c.pendingBalance])
      );
    } else {
      downloadCsv(
        `ksai_expense_report_${from}_to_${to}.csv`,
        ['Date', 'Category', 'Description', 'Method', 'Amount'],
        data.expenses.map((e) => [
          formatDateShort(e.expenseDate),
          e.category,
          e.description,
          e.paymentMethod,
          e.amount,
        ])
      );
    }
  };

  const handleExportPdf = () => {
    if (!data) return;
    const shopTitle = shop?.name || 'KSAI Kirana Store';
    const summary = [
      `Date Range: ${from} to ${to}`,
      `Total Sales: INR ${data.pnl.totalSales.toFixed(2)} | COGS: INR ${data.pnl.cogs.toFixed(2)}`,
      `Total Expenses: INR ${data.pnl.totalExpenses.toFixed(2)} | Net Profit: INR ${data.pnl.netProfit.toFixed(2)}`,
    ];

    if (reportTab === 'inventory') {
      downloadReportPdf(
        'Inventory Report',
        shopTitle,
        summary,
        ['Product', 'SKU', 'Qty', 'Cost', 'Sell'],
        data.inventory.map((p) => [p.name, p.sku, `${p.quantity} ${p.unit}`, p.purchasePrice, p.sellingPrice])
      );
    } else if (reportTab === 'credit') {
      downloadReportPdf(
        'Customer Credit Report',
        shopTitle,
        summary,
        ['Customer', 'Mobile', 'Purchases', 'Pending'],
        data.customers.map((c) => [c.name, c.mobile, c.totalPurchases, c.pendingBalance])
      );
    } else if (reportTab === 'expenses') {
      downloadReportPdf(
        'Expense Report',
        shopTitle,
        summary,
        ['Date', 'Category', 'Description', 'Amount'],
        data.expenses.map((e) => [formatDateShort(e.expenseDate), e.category, e.description, e.amount])
      );
    } else {
      downloadReportPdf(
        reportTab === 'pnl' ? 'Profit & Loss Report' : 'Sales Report',
        shopTitle,
        summary,
        ['Invoice', 'Date', 'Method', 'Status', 'Total'],
        data.sales.map((s) => [
          s.invoiceNumber,
          formatDateShort(s.saleDate),
          s.paymentMethod.toUpperCase(),
          s.paymentStatus,
          s.totalAmount,
        ])
      );
    }
  };

  const q = search.trim().toLowerCase();

  return (
    <div className="space-y-6">
      {/* Filter & Export Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <span className="text-slate-400">to</span>
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search records..."
              className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="px-3.5 py-2 rounded-lg bg-[#0B1F3A] text-white dark:bg-sky-500 dark:text-slate-950 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            Export PDF
          </button>
        </div>
      </div>

      {/* Report Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-fit">
        {[
          { id: 'sales', label: 'Sales Ledger' },
          { id: 'pnl', label: 'Profit & Loss' },
          { id: 'inventory', label: 'Inventory Valuation' },
          { id: 'credit', label: 'Customer Credit' },
          { id: 'expenses', label: 'Expenses' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setReportTab(t.id as any)}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
              reportTab === t.id
                ? 'bg-[#0B1F3A] text-white dark:bg-sky-500 dark:text-slate-950'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs flex items-center justify-between gap-3">
          <span>{error}</span>
          <button
            type="button"
            onClick={loadReports}
            className="px-3 py-1 rounded-lg bg-rose-600 text-white font-semibold cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* P&L Summary Strip */}
      {data && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 text-xs">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <div className="text-slate-500">Total Sales</div>
            <div className="mt-1 text-base font-bold tabular-nums">{formatINR(data.pnl.totalSales)}</div>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <div className="text-slate-500">COGS</div>
            <div className="mt-1 text-base font-bold tabular-nums">{formatINR(data.pnl.cogs)}</div>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <div className="text-slate-500">Gross Profit</div>
            <div className="mt-1 text-base font-bold tabular-nums">{formatINR(data.pnl.grossProfit)}</div>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <div className="text-slate-500">GST Collected</div>
            <div className="mt-1 text-base font-bold tabular-nums">{formatINR(data.pnl.totalTax)}</div>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <div className="text-slate-500">Expenses</div>
            <div className="mt-1 text-base font-bold tabular-nums text-amber-600">
              {formatINR(data.pnl.totalExpenses)}
            </div>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <div className="text-slate-500">Net Profit</div>
            <div
              className={`mt-1 text-base font-bold tabular-nums ${
                data.pnl.netProfit >= 0 ? 'text-emerald-600' : 'text-red-600'
              }`}
            >
              {formatINR(data.pnl.netProfit)}
            </div>
          </div>
        </div>
      )}

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden text-xs">
        {loading || !data ? (
          <div className="p-10 text-center text-slate-500">Generating report...</div>
        ) : reportTab === 'inventory' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-3 px-4">Product</th>
                  <th className="py-3 px-4">SKU</th>
                  <th className="py-3 px-4 text-right">Stock</th>
                  <th className="py-3 px-4 text-right">Cost Value</th>
                  <th className="py-3 px-4 text-right">Retail Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 tabular-nums">
                {data.inventory
                  .filter((p) => !q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q))
                  .map((p) => (
                    <tr key={p.id}>
                      <td className="py-2.5 px-4 font-medium">{p.name}</td>
                      <td className="py-2.5 px-4 font-mono">{p.sku}</td>
                      <td className="py-2.5 px-4 text-right">
                        {p.quantity} {p.unit}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        {formatINR(Number(p.purchasePrice) * Number(p.quantity))}
                      </td>
                      <td className="py-2.5 px-4 text-right font-semibold">
                        {formatINR(Number(p.sellingPrice) * Number(p.quantity))}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        ) : reportTab === 'credit' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4">Mobile</th>
                  <th className="py-3 px-4 text-right">Total Purchases</th>
                  <th className="py-3 px-4 text-right">Pending Credit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 tabular-nums">
                {data.customers
                  .filter((c) => !q || c.name.toLowerCase().includes(q) || c.mobile.includes(q))
                  .map((c) => (
                    <tr key={c.id}>
                      <td className="py-2.5 px-4 font-medium">{c.name}</td>
                      <td className="py-2.5 px-4 font-mono">{c.mobile}</td>
                      <td className="py-2.5 px-4 text-right">{formatINR(c.totalPurchases)}</td>
                      <td className="py-2.5 px-4 text-right font-semibold text-amber-600">
                        {formatINR(c.pendingBalance)}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        ) : reportTab === 'expenses' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Description</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 tabular-nums">
                {data.expenses
                  .filter((e) => !q || e.description.toLowerCase().includes(q) || e.category.toLowerCase().includes(q))
                  .map((e) => (
                    <tr key={e.id}>
                      <td className="py-2.5 px-4 text-slate-500">{formatDateShort(e.expenseDate)}</td>
                      <td className="py-2.5 px-4 font-medium">{e.category}</td>
                      <td className="py-2.5 px-4">{e.description}</td>
                      <td className="py-2.5 px-4 text-right font-semibold">{formatINR(e.amount)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-3 px-4">Invoice</th>
                  <th className="py-3 px-4">Date & Time</th>
                  <th className="py-3 px-4">Method</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">GST</th>
                  <th className="py-3 px-4 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 tabular-nums">
                {data.sales
                  .filter(
                    (s) =>
                      !q ||
                      s.invoiceNumber.toLowerCase().includes(q) ||
                      s.paymentMethod.toLowerCase().includes(q)
                  )
                  .map((s) => (
                    <tr key={s.id}>
                      <td className="py-2.5 px-4 font-mono font-medium">{s.invoiceNumber}</td>
                      <td className="py-2.5 px-4 text-slate-500">{formatDateTime(s.saleDate)}</td>
                      <td className="py-2.5 px-4 uppercase">{s.paymentMethod}</td>
                      <td className="py-2.5 px-4 capitalize">{s.paymentStatus}</td>
                      <td className="py-2.5 px-4 text-right">{formatINR(s.taxAmount)}</td>
                      <td className="py-2.5 px-4 text-right font-semibold">{formatINR(s.totalAmount)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
