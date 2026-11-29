import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  Boxes,
  Building2,
  CalendarDays,
  CalendarRange,
  Camera,
  FileSpreadsheet,
  History,
  Lightbulb,
  LineChart as LineChartIcon,
  Mic,
  ReceiptIndianRupee,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  TrendingUp,
  Truck,
  Users,
  Wallet,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatDateTime, formatINR } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { useVoice } from '../context/VoiceContext';
import { KiranaShop3DShowcase } from '../components/KiranaShop3DShowcase';
import type { AppPage, ProductRecord, SaleRecord } from '../types';

interface DashboardData {
  shopCode?: string;
  stats: {
    todaySales: number;
    todayOrders?: number;
    totalSales?: number;
    totalOrders?: number;
    todayExpenses: number;
    totalExpenses?: number;
    todayProfit: number;
    totalProfit: number;
    totalProducts: number;
    availableStockUnits?: number;
    lowStockCount: number;
    totalCustomers: number;
    pendingPayments: number;
    monthlyRevenue: number;
    weeklySales?: number;
  };
  bestSellingProducts?: Array<{
    productName: string;
    unitsSold: number;
    revenue: number;
  }>;
  historicalSummary?: {
    confirmedUploadsCount: number;
    confirmedRecordsCount: number;
    historicalSalesTotal: number;
    historicalPurchasesTotal: number;
  };
  dailySeries: Array<{ date: string; sales: number; expenses: number }>;
  weeklySeries: Array<{ week: string; sales: number; expenses: number }>;
  monthlySeries: Array<{ month: string; revenue: number; expenses: number }>;
  recentTransactions: SaleRecord[];
  lowStockAlerts: ProductRecord[];
}

interface AiReport {
  dailySummary: string;
  weeklyComparison: string;
  inventoryRecommendations: string[];
  expenseInsights: string[];
  businessImprovements: string[];
  predictionsDisclaimer: string;
}

function useAnimatedValue(target: number, disabled: boolean, durationMs = 500): number {
  const [val, setVal] = useState(target);
  const prevRef = useRef(target);

  useEffect(() => {
    if (disabled || durationMs <= 0) {
      prevRef.current = target;
      setVal(target);
      return;
    }
    const startVal = prevRef.current;
    if (startVal === target) return;
    const startTime = performance.now();
    let rafId = 0;
    const step = (now: number) => {
      const progress = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      setVal(startVal + (target - startVal) * eased);
      if (progress < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        prevRef.current = target;
      }
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [target, disabled, durationMs]);

  return val;
}

export const DashboardPage: React.FC<{ onNavigate: (page: AppPage) => void }> = ({
  onNavigate,
}) => {
  const { user, shop, permissions, registrationWelcome, clearRegistrationWelcome } = useAuth();
  const { playWelcomeOncePerSession, reducedMotion, reportError } = useVoice();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [fromDate, setFromDate] = useState(() => {
    const d = new Date(Date.now() - 30 * 86400000);
    return d.toISOString().slice(0, 10);
  });
  const [toDate, setToDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [chartTab, setChartTab] = useState<'daily' | 'weekly' | 'monthly'>('daily');

  const [aiReport, setAiReport] = useState<AiReport | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<DashboardData>(
        `/api/dashboard?from=${encodeURIComponent(fromDate)}&to=${encodeURIComponent(toDate)}`
      );
      setData(res);
    } catch (err: any) {
      const msg = err?.message || 'Unable to load dashboard metrics.';
      setError(msg);
      reportError(err, 'dashboard', loadDashboard);
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate, reportError]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    const timer = setTimeout(() => {
      playWelcomeOncePerSession();
    }, 350);
    return () => clearTimeout(timer);
  }, [playWelcomeOncePerSession]);

  const handleGenerateAi = async () => {
    setAiLoading(true);
    setAiError('');
    try {
      const res = await apiRequest<AiReport>('/api/ai/analytics', {
        method: 'POST',
        body: JSON.stringify({ language: user?.preferredLanguage || 'en' }),
      });
      setAiReport(res);
    } catch (err: any) {
      const msg = err?.message || 'Failed to generate AI recommendations.';
      setAiError(msg);
      reportError(err, 'ai_analytics', handleGenerateAi);
    } finally {
      setAiLoading(false);
    }
  };

  const s = data?.stats;
  const animTodaySales = useAnimatedValue(s?.todaySales ?? 0, reducedMotion);
  const animTotalSales = useAnimatedValue(s?.totalSales ?? 0, reducedMotion);
  const animTotalExpenses = useAnimatedValue(s?.totalExpenses ?? 0, reducedMotion);
  const animPeriodProfit = useAnimatedValue(s?.totalProfit ?? 0, reducedMotion);
  const animPendingCredit = useAnimatedValue(s?.pendingPayments ?? 0, reducedMotion);
  const animMonthlyRev = useAnimatedValue(s?.monthlyRevenue ?? 0, reducedMotion);

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
              className="h-24 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse"
            />
          ))}
        </div>
      </div>
    );
  }

  const isCashier = user?.role === 'cashier_assistant';

  const statCards = [
    {
      label: "Today's Sales",
      value: formatINR(animTodaySales),
      sub: `Today's orders: ${s?.todayOrders ?? 0} · Expenses: ${formatINR(s?.todayExpenses)}`,
    },
    {
      label: 'Total Sales',
      value: formatINR(animTotalSales),
      sub: `Total Orders: ${s?.totalOrders ?? 0} · Week: ${formatINR(s?.weeklySales ?? 0)}`,
    },
    {
      label: 'Monthly Sales',
      value: formatINR(animMonthlyRev),
      sub: `Period profit: ${formatINR(animPeriodProfit)}`,
      tone: (s?.totalProfit ?? 0) >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600',
    },
    {
      label: 'Total Orders',
      value: String(s?.totalOrders ?? 0),
      sub: `Today: ${s?.todayOrders ?? 0} · Customers: ${s?.totalCustomers ?? 0}`,
    },
    {
      label: 'Total Products',
      value: String(s?.totalProducts ?? 0),
      sub: 'Active SKUs in shop catalog',
    },
    {
      label: 'Available Stock',
      value: `${Number(s?.availableStockUnits ?? 0).toLocaleString('en-IN')} units`,
      sub: 'Total live units across shelves',
    },
    {
      label: 'Low-Stock Products',
      value: String(s?.lowStockCount ?? 0),
      sub: 'At or below minimum stock',
      tone: (s?.lowStockCount ?? 0) > 0 ? 'text-amber-600 dark:text-amber-400' : undefined,
    },
    {
      label: 'Expenses & Udhaar',
      value: formatINR(animTotalExpenses),
      sub: `Pending credit: ${formatINR(animPendingCredit)}`,
      tone: (s?.pendingPayments ?? 0) > 0 ? 'text-amber-600 dark:text-amber-400' : undefined,
    },
  ];

  const quickAccessItems: Array<{
    id: AppPage;
    label: string;
    desc: string;
    icon: React.FC<{ className?: string }>;
    visible: boolean;
  }> = [
    {
      id: 'sales',
      label: 'Sales',
      desc: 'Create POS bills & invoices',
      icon: ShoppingBag,
      visible: !isCashier || Boolean(permissions?.canCreateSales),
    },
    {
      id: 'inventory',
      label: 'Inventory',
      desc: 'Products & stock alerts',
      icon: Boxes,
      visible: !isCashier || Boolean(permissions?.canManageInventory),
    },
    {
      id: 'customers',
      label: 'Customers',
      desc: 'Directory & history',
      icon: Users,
      visible: !isCashier || Boolean(permissions?.canManageCustomers),
    },
    {
      id: 'customers',
      label: 'Udhaar',
      desc: 'Track & collect credit',
      icon: Wallet,
      visible: !isCashier || Boolean(permissions?.canManageCustomers),
    },
    {
      id: 'expenses',
      label: 'Expenses',
      desc: 'Log shop payouts',
      icon: ReceiptIndianRupee,
      visible: !isCashier || Boolean(permissions?.canManageExpenses),
    },
    {
      id: 'suppliers',
      label: 'Suppliers',
      desc: 'Wholesale vendors',
      icon: Truck,
      visible: !isCashier || Boolean(permissions?.canManageInventory),
    },
    {
      id: 'reports',
      label: 'Reports',
      desc: 'Export PDF & CSV',
      icon: FileSpreadsheet,
      visible: !isCashier || Boolean(permissions?.canViewReports),
    },
    {
      id: 'analysis',
      label: 'Shop Analysis',
      desc: 'AI BI & profit chat',
      icon: LineChartIcon,
      visible: !isCashier || Boolean(permissions?.canViewReports),
    },
    {
      id: 'scanner',
      label: 'Camera Scanner',
      desc: 'Scan packs & barcodes',
      icon: Camera,
      visible: !isCashier || Boolean(permissions?.canManageInventory),
    },
    {
      id: 'shop_profile',
      label: 'My Shop Profile',
      desc: 'Business goals & type',
      icon: Building2,
      visible: !isCashier,
    },
    {
      id: 'ai_history',
      label: 'AI History',
      desc: 'Saved chats & notes',
      icon: History,
      visible: true,
    },
    {
      id: 'recommendations',
      label: 'Smart Advice',
      desc: 'Priority actions',
      icon: Lightbulb,
      visible: !isCashier || Boolean(permissions?.canViewReports),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Top Filter & Quick Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <label className="flex items-center gap-2 text-slate-600 dark:text-slate-400">
            <span>From</span>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </label>
          <label className="flex items-center gap-2 text-slate-600 dark:text-slate-400">
            <span>To</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </label>
          <button
            type="button"
            onClick={loadDashboard}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('weekly')}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <CalendarDays className="w-3.5 h-3.5 text-sky-600" />
            Weekly
          </button>
          <button
            type="button"
            onClick={() => onNavigate('monthly')}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <CalendarRange className="w-3.5 h-3.5 text-sky-600" />
            Monthly
          </button>
          <button
            type="button"
            onClick={() => onNavigate('sales')}
            className="px-3.5 py-2 rounded-lg bg-[#0B1F3A] text-white dark:bg-sky-500 dark:text-slate-950 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
          >
            + New Sale
          </button>
          <button
            type="button"
            onClick={() => onNavigate('voice')}
            className="px-3.5 py-2 rounded-lg bg-[#7C3AED] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Mic className="w-3.5 h-3.5" />
            Speak Command
          </button>
        </div>
      </div>

      {registrationWelcome && (
        <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex flex-wrap items-center justify-between gap-3 text-xs text-emerald-800 dark:text-emerald-200">
          <div className="font-medium">{registrationWelcome}</div>
          <button
            type="button"
            onClick={clearRegistrationWelcome}
            className="px-2.5 py-1 rounded border border-emerald-300 dark:border-emerald-700 font-semibold cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Animated 3D Kirana Storefront & Waving Shopkeeper Showcase */}
      <KiranaShop3DShowcase
        shopName={shop?.name || 'KSAI Smart Kirana'}
        shopCode={data?.shopCode || shop?.shopCode}
        ownerName={user?.fullName}
        todaySales={s?.todaySales ?? 0}
        totalOrders={s?.totalOrders ?? 0}
        totalProducts={s?.totalProducts ?? 0}
        reducedMotion={reducedMotion}
        onOpenPos={() => onNavigate('sales')}
        onOpenInventory={() => onNavigate('inventory')}
        onOpenHistorical={() => onNavigate('historical')}
      />

      {/* Fresh Shop Empty-State Welcome Banner */}
      {(s?.totalOrders ?? 0) === 0 && (
        <div className="p-4 rounded-xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs sm:text-sm font-medium text-sky-900 dark:text-sky-200">
            Welcome to KSAI Kirana AI Assistant! Your shop is ready. Start adding your sales and
            inventory to receive AI-powered business insights.
          </p>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('sales')}
              className="px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white dark:bg-sky-500 dark:text-slate-950 text-xs font-semibold cursor-pointer"
            >
              Add First Sale
            </button>
            <button
              type="button"
              onClick={() => onNavigate('historical')}
              className="px-3 py-1.5 rounded-lg bg-[#7C3AED] text-white text-xs font-semibold cursor-pointer"
            >
              Upload Historical Data
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* 8 KPI Metrics with lightweight animations */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {statCards.map((card, idx) => (
          <div
            key={card.label}
            style={!reducedMotion ? { animationDelay: `${idx * 40}ms` } : undefined}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 ksai-fade-up ksai-card-hover"
          >
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {card.label}
            </div>
            <div
              className={`mt-2 text-2xl font-bold tabular-nums tracking-tight ${
                card.tone || 'text-slate-900 dark:text-white'
              }`}
            >
              {card.value}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {card.sub}
            </div>
          </div>
        ))}
      </div>

      {/* Quick Access Hub */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
        <div className="flex items-center justify-between mb-3.5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Quick Access Workspace
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Jump directly to daily shop tools, camera product scanner, or AI business intelligence
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {quickAccessItems
            .filter((item) => item.visible)
            .map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={`${item.id}-${item.label}`}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  className="text-left p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F4F8FC]/60 dark:bg-[#071120]/60 hover:border-sky-400 dark:hover:border-sky-600 ksai-card-hover cursor-pointer"
                >
                  <Icon className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                  <div className="mt-2 text-xs font-semibold text-slate-900 dark:text-white">
                    {item.label}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {item.desc}
                  </div>
                </button>
              );
            })}
        </div>
      </section>

      {/* Charts + AI Analyst Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Weekly & Monthly Performance Trends
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Computed directly from PostgreSQL sales and expense tables
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {(['daily', 'weekly', 'monthly'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setChartTab(tab)}
                  className={`px-3 py-1 text-xs font-medium rounded-md capitalize cursor-pointer ${
                    chartTab === tab
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              {chartTab === 'daily' ? (
                <AreaChart data={data?.dailySeries || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Area
                    type="monotone"
                    dataKey="sales"
                    name="Sales (INR)"
                    stroke="#0EA5E9"
                    fill="#0EA5E9"
                    fillOpacity={0.18}
                    strokeWidth={2}
                    isAnimationActive={!reducedMotion}
                  />
                  <Area
                    type="monotone"
                    dataKey="expenses"
                    name="Expenses (INR)"
                    stroke="#EA580C"
                    fill="#EA580C"
                    fillOpacity={0.12}
                    strokeWidth={2}
                    isAnimationActive={!reducedMotion}
                  />
                </AreaChart>
              ) : chartTab === 'weekly' ? (
                <BarChart data={data?.weeklySeries || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                  <XAxis dataKey="week" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar
                    dataKey="sales"
                    name="Sales (INR)"
                    fill="#0B1F3A"
                    radius={[4, 4, 0, 0]}
                    isAnimationActive={!reducedMotion}
                  />
                  <Bar
                    dataKey="expenses"
                    name="Expenses (INR)"
                    fill="#EA580C"
                    radius={[4, 4, 0, 0]}
                    isAnimationActive={!reducedMotion}
                  />
                </BarChart>
              ) : (
                <LineChart data={data?.monthlySeries || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Line
                    type="monotone"
                    dataKey="revenue"
                    name="Revenue (INR)"
                    stroke="#7C3AED"
                    strokeWidth={2.5}
                    isAnimationActive={!reducedMotion}
                  />
                  <Line
                    type="monotone"
                    dataKey="expenses"
                    name="Expenses (INR)"
                    stroke="#EA580C"
                    strokeWidth={2}
                    isAnimationActive={!reducedMotion}
                  />
                </LineChart>
              )}
            </ResponsiveContainer>
          </div>
        </div>

        {/* AI Business Analyst Card */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#7C3AED]" />
                <span>AI Business Analyst</span>
              </h2>
              <button
                type="button"
                disabled={aiLoading}
                onClick={handleGenerateAi}
                className="px-3 py-1.5 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-medium disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
              >
                {aiLoading ? 'Analyzing...' : aiReport ? 'Refresh AI' : 'Analyze Store'}
              </button>
            </div>

            {aiError && <p className="mt-3 text-xs text-red-600 dark:text-red-400">{aiError}</p>}

            {!aiReport ? (
              <div className="mt-5 space-y-3 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                <p>
                  Run Gemini AI analysis on your real PostgreSQL sales, slow-moving SKUs, low-stock
                  items, and expense categories.
                </p>
                <p className="text-slate-500">
                  Every insight separates verified database calculations from advisory restocking
                  recommendations.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('analysis')}
                  className="text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
                >
                  Open Full Shop Analysis Assistant →
                </button>
              </div>
            ) : (
              <div className="mt-4 space-y-3 text-xs">
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white">Daily Summary</div>
                  <p className="mt-0.5 text-slate-600 dark:text-slate-300 leading-relaxed">
                    {aiReport.dailySummary}
                  </p>
                </div>
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white">
                    Weekly Comparison
                  </div>
                  <p className="mt-0.5 text-slate-600 dark:text-slate-300 leading-relaxed">
                    {aiReport.weeklyComparison}
                  </p>
                </div>
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white">
                    Inventory Recommendations
                  </div>
                  <ul className="mt-1 space-y-1 text-slate-600 dark:text-slate-300 list-disc pl-4">
                    {aiReport.inventoryRecommendations.slice(0, 3).map((rec, idx) => (
                      <li key={idx}>{rec}</li>
                    ))}
                  </ul>
                </div>
                <p className="text-[11px] text-slate-400 pt-2 border-t border-slate-200 dark:border-slate-800">
                  {aiReport.predictionsDisclaimer}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Recent Transactions & Low Stock Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-sky-600" />
              <span>Recent Transactions</span>
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('sales')}
              className="text-xs font-medium text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
            >
              View All Sales
            </button>
          </div>

          {!data?.recentTransactions.length ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              No sales recorded yet. Create your first invoice or speak a command in Voice AI.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 pr-3 font-medium">Invoice</th>
                    <th className="py-2.5 px-3 font-medium">Date</th>
                    <th className="py-2.5 px-3 font-medium">Method</th>
                    <th className="py-2.5 px-3 font-medium">Status</th>
                    <th className="py-2.5 pl-3 font-medium text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 tabular-nums">
                  {data.recentTransactions.map((tx) => (
                    <tr key={tx.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <td className="py-2.5 pr-3 font-mono font-medium text-slate-900 dark:text-white">
                        {tx.invoiceNumber}
                      </td>
                      <td className="py-2.5 px-3 text-slate-500 dark:text-slate-400">
                        {formatDateTime(tx.saleDate)}
                      </td>
                      <td className="py-2.5 px-3 uppercase">{tx.paymentMethod}</td>
                      <td className="py-2.5 px-3 capitalize">{tx.paymentStatus}</td>
                      <td className="py-2.5 pl-3 text-right font-semibold text-slate-900 dark:text-white">
                        {formatINR(tx.totalAmount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              <span>Inventory Alerts</span>
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="text-xs font-medium text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
            >
              Manage Stock
            </button>
          </div>

          {!data?.lowStockAlerts.length ? (
            <p className="text-xs text-emerald-600 dark:text-emerald-400 py-6 text-center">
              All products are above their minimum stock thresholds.
            </p>
          ) : (
            <div className="space-y-3">
              {data.lowStockAlerts.map((item) => (
                <div
                  key={item.id}
                  className="py-2.5 border-b border-slate-100 dark:border-slate-800 last:border-b-0 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-slate-900 dark:text-white truncate">
                      {item.name}
                    </div>
                    <div className="text-slate-500 dark:text-slate-400">
                      {item.categoryName} · Min {item.minStockLevel} {item.unit}
                    </div>
                  </div>
                  <div className="font-mono font-semibold text-amber-600 dark:text-amber-400 shrink-0 tabular-nums">
                    {item.quantity} {item.unit}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Best-Selling Products + Separated Historical Records Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Best-Selling Products
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('analysis')}
              className="text-xs font-medium text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
            >
              Full BI
            </button>
          </div>
          {!data?.bestSellingProducts?.length ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              No live sales recorded yet. Best-selling products appear automatically as bills are added.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs tabular-nums">
              {data.bestSellingProducts.map((item) => (
                <div key={item.productName} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-medium text-slate-900 dark:text-white truncate">
                      {item.productName}
                    </div>
                    <div className="text-slate-500">{item.unitsSold} units sold</div>
                  </div>
                  <div className="font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                    {formatINR(item.revenue)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Historical Business Records (Separate from Live Sales)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Uploaded past bills, stock registers, and wholesale purchase invoices never mix into Today&apos;s Sales.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('historical')}
              className="px-3.5 py-2 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              Open Historical Analysis
            </button>
          </div>

          {data?.historicalSummary && data.historicalSummary.confirmedUploadsCount > 0 ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs tabular-nums">
              <div className="p-3 rounded-lg bg-[#F4F8FC] dark:bg-[#071120] border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500">Confirmed Uploads</div>
                <div className="mt-1 text-lg font-bold text-slate-900 dark:text-white">
                  {data.historicalSummary.confirmedUploadsCount}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-[#F4F8FC] dark:bg-[#071120] border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500">Historical Rows</div>
                <div className="mt-1 text-lg font-bold text-slate-900 dark:text-white">
                  {data.historicalSummary.confirmedRecordsCount}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-[#F4F8FC] dark:bg-[#071120] border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500">Past Sales Total</div>
                <div className="mt-1 text-lg font-bold text-sky-700 dark:text-sky-400">
                  {formatINR(data.historicalSummary.historicalSalesTotal)}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-[#F4F8FC] dark:bg-[#071120] border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500">Past Purchases Total</div>
                <div className="mt-1 text-lg font-bold text-[#7C3AED] dark:text-violet-400">
                  {formatINR(data.historicalSummary.historicalPurchasesTotal)}
                </div>
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-lg bg-[#F4F8FC] dark:bg-[#071120] border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
              No historical bills or Excel/PDF reports uploaded yet. Upload past records anytime for
              AI restocking recommendations (Buy / Do Not Buy / Monitor).
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
