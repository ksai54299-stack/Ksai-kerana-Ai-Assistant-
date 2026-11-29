import React, { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ChevronLeft, ChevronRight, RefreshCw, Sparkles, Volume2 } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatDateTime, formatINR } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { useVoice } from '../context/VoiceContext';

interface PeriodData {
  mode: 'weekly' | 'monthly';
  offset: number;
  periodLabel: string;
  periodStart: string;
  periodEnd: string;
  current: {
    salesTotal: number;
    billCount: number;
    unitsSold: number;
    purchasesTotal: number;
    expensesTotal: number;
    cogsTotal: number;
    estimatedGrossProfit: number;
    estimatedNetProfit: number;
    creditAdded: number;
    repaymentsTotal: number;
    outstandingCredit: number;
  };
  previous: {
    salesTotal: number;
    expensesTotal: number;
    estimatedNetProfit: number;
    unitsSold: number;
  };
  comparison: {
    salesDeltaPct: number;
    expensesDeltaPct: number;
    profitDeltaPct: number;
  };
  bestSelling: Array<{ name: string; unitsSold: number; revenue: number }>;
  slowMoving: Array<{ name: string; currentStock: number; unit: string; unitsSold: number }>;
  stockChanges: Array<{
    id: number;
    productName: string;
    movementType: string;
    quantityChange: number;
    newQuantity: number;
    reason: string;
    createdAt: string;
  }>;
  chartSeries: Array<{ label: string; sales: number; expenses: number }>;
}

interface PeriodAiInsights {
  executiveSummary: string;
  comparisonNote: string;
  wins: string[];
  risks: string[];
  nextPeriodActions: Array<{ action: string; reason: string; supportingData: string }>;
}

export const PeriodAnalysisPage: React.FC<{ mode: 'weekly' | 'monthly' }> = ({ mode }) => {
  const { user } = useAuth();
  const { settings: voiceSettings, speak, reducedMotion, reportError } = useVoice();
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<PeriodData | null>(null);
  const [loading, setLoading] = useState(true);
  const [insights, setInsights] = useState<PeriodAiInsights | null>(null);
  const [aiLoading, setAiLoading] = useState(false);

  useEffect(() => {
    setOffset(0);
    setInsights(null);
  }, [mode]);

  const loadPeriod = useCallback(async () => {
    setLoading(true);
    setInsights(null);
    try {
      const res = await apiRequest<PeriodData>(`/api/analysis/${mode}?offset=${offset}`);
      setData(res);
    } catch (err) {
      reportError(err, `${mode}_analysis`, loadPeriod);
    } finally {
      setLoading(false);
    }
  }, [mode, offset, reportError]);

  useEffect(() => {
    loadPeriod();
  }, [loadPeriod]);

  const handleGenerateInsights = async () => {
    setAiLoading(true);
    try {
      const lang = (voiceSettings.language || user?.preferredLanguage || 'en').split('-')[0];
      const res = await apiRequest<{ insights: PeriodAiInsights }>('/api/analysis/period-insights', {
        method: 'POST',
        body: JSON.stringify({ mode, offset, language: lang, saveReport: true }),
      });
      setInsights(res.insights);
      if (voiceSettings.assistantVoiceEnabled && !voiceSettings.muted && res.insights?.executiveSummary) {
        speak(res.insights.executiveSummary, { language: lang });
      }
    } catch (err) {
      reportError(err, `${mode}_insights`, handleGenerateInsights);
    } finally {
      setAiLoading(false);
    }
  };

  const renderDelta = (pct: number, inverseGood = false) => {
    const positive = pct >= 0;
    const good = inverseGood ? !positive : positive;
    return (
      <span
        className={`text-xs font-semibold tabular-nums ${
          good ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
        }`}
      >
        {positive ? `+${pct}%` : `${pct}%`} vs prev {mode === 'weekly' ? 'week' : 'month'}
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* Period Selector Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs font-medium text-sky-700 dark:text-sky-400 uppercase tracking-wide">
            {mode === 'weekly' ? 'Weekly Performance Review' : 'Monthly Business Report'}
          </div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
            {data?.periodLabel || 'Loading period...'}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setOffset((o) => o + 1)}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            Previous
          </button>
          <button
            type="button"
            disabled={offset === 0}
            onClick={() => setOffset((o) => Math.max(0, o - 1))}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
          >
            Next
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={loadPeriod}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={aiLoading || loading}
            onClick={handleGenerateInsights}
            className="px-3.5 py-1.5 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {aiLoading ? 'Generating...' : 'Generate & Save AI Insights'}
          </button>
        </div>
      </div>

      {loading && !data ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-24 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse"
            />
          ))}
        </div>
      ) : data ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 ksai-card-hover">
              <div className="text-xs text-slate-500">Total Sales ({data.current.billCount} bills)</div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                {formatINR(data.current.salesTotal)}
              </div>
              <div className="mt-1">{renderDelta(data.comparison.salesDeltaPct)}</div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 ksai-card-hover">
              <div className="text-xs text-slate-500">Expenses & Stock Purchases</div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                {formatINR(data.current.expensesTotal)}
              </div>
              <div className="mt-1 text-xs text-slate-500 tabular-nums">
                Purchases: {formatINR(data.current.purchasesTotal)} ·{' '}
                {renderDelta(data.comparison.expensesDeltaPct, true)}
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 ksai-card-hover">
              <div className="text-xs text-slate-500">Estimated Net Profit</div>
              <div
                className={`mt-1 text-2xl font-bold tabular-nums ${
                  data.current.estimatedNetProfit >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600'
                }`}
              >
                {formatINR(data.current.estimatedNetProfit)}
              </div>
              <div className="mt-1">{renderDelta(data.comparison.profitDeltaPct)}</div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 ksai-card-hover">
              <div className="text-xs text-slate-500">Customer Credit & Repayments</div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-sky-700 dark:text-sky-400">
                {formatINR(data.current.repaymentsTotal)}
              </div>
              <div className="mt-1 text-xs text-slate-500 tabular-nums">
                Credit added: {formatINR(data.current.creditAdded)} · Due:{' '}
                {formatINR(data.current.outstandingCredit)}
              </div>
            </div>
          </div>

          {insights && (
            <div className="bg-white dark:bg-slate-900 border border-sky-200 dark:border-sky-800 rounded-xl p-5 space-y-4 ksai-fade-up">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#7C3AED]" />
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Saved AI Period Insights ({data.periodLabel})
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => speak(insights.executiveSummary, { forceUnmuted: true })}
                  className="text-xs font-semibold text-sky-700 dark:text-sky-400 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Volume2 className="w-3.5 h-3.5" /> Read Summary
                </button>
              </div>
              <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                {insights.executiveSummary}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">{insights.comparisonNote}</p>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                <div className="p-3 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900">
                  <div className="font-semibold text-emerald-800 dark:text-emerald-300 mb-1.5">
                    Wins
                  </div>
                  <ul className="list-disc pl-4 space-y-1 text-slate-700 dark:text-slate-200">
                    {insights.wins.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
                <div className="p-3 rounded-lg bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900">
                  <div className="font-semibold text-amber-800 dark:text-amber-300 mb-1.5">
                    Watchlist & Risks
                  </div>
                  <ul className="list-disc pl-4 space-y-1 text-slate-700 dark:text-slate-200">
                    {insights.risks.map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </div>
                <div className="p-3 rounded-lg bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-900">
                  <div className="font-semibold text-sky-800 dark:text-sky-300 mb-1.5">
                    Next Period Actions
                  </div>
                  <ul className="space-y-1.5 text-slate-700 dark:text-slate-200">
                    {insights.nextPeriodActions.map((a, i) => (
                      <li key={i}>
                        <span className="font-semibold">{a.action}</span> — {a.reason} (
                        {a.supportingData})
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">
              {mode === 'weekly' ? 'Daily Breakdown Inside Week' : 'Daily Trend Inside Month'}
            </h3>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.chartSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar
                    dataKey="sales"
                    name="Sales (INR)"
                    fill="#0EA5E9"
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
              </ResponsiveContainer>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
                Top Products in Period
              </h3>
              {data.bestSelling.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">No sales in this period.</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs tabular-nums">
                  {data.bestSelling.map((p) => (
                    <div key={p.name} className="py-2 flex justify-between">
                      <span>
                        {p.name} ({p.unitsSold})
                      </span>
                      <span className="font-semibold">{formatINR(p.revenue)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
                Slow-Moving Items
              </h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs tabular-nums">
                {data.slowMoving.map((p) => (
                  <div key={p.name} className="py-2 flex justify-between">
                    <span>{p.name}</span>
                    <span className="text-slate-500">
                      {p.unitsSold} sold · {p.currentStock} {p.unit} left
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
                Stock Changes ({data.stockChanges.length})
              </h3>
              {data.stockChanges.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">
                  No stock movements in this window.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs tabular-nums max-h-60 overflow-y-auto">
                  {data.stockChanges.map((sc) => (
                    <div key={sc.id} className="py-2 flex justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate font-medium">{sc.productName}</div>
                        <div className="text-[11px] text-slate-500">
                          {sc.movementType} · {formatDateTime(sc.createdAt)}
                        </div>
                      </div>
                      <span className="font-mono font-semibold shrink-0">
                        {sc.quantityChange >= 0 ? `+${sc.quantityChange}` : sc.quantityChange}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
};
