import React, { useCallback, useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Bot, Calendar, RefreshCw, Send, Sparkles, TrendingUp, Volume2 } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatDateTime, formatINR } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { useVoice } from '../context/VoiceContext';

interface AnalysisOverviewResponse {
  range: { from: string; to: string };
  metrics: {
    totalSales: number;
    totalPurchases: number;
    restockUnits: number;
    totalExpenses: number;
    cogs: number;
    estimatedGrossProfit: number;
    estimatedNetProfit: number;
    profitDataComplete: boolean;
    monthlyRevenue: number;
    weeklySales: number;
    totalItemsSold: number;
    outstandingCredit: number;
    customerRepayments: number;
    totalProductsCount: number;
    lowStockCount: number;
  };
  bestSellingProducts: Array<{
    name: string;
    unitsSold: number;
    revenue: number;
    cogs: number;
  }>;
  slowMovingProducts: Array<{
    id: number;
    name: string;
    categoryName: string;
    currentStock: number;
    unit: string;
    unitsSold: number;
    revenue: number;
  }>;
  lowStockProducts: Array<{
    id: number;
    name: string;
    categoryName: string;
    quantity: number;
    minStockLevel: number;
    unit: string;
  }>;
  expenseByCategory: Array<{ category: string; total: number }>;
  stockTrends: Array<{
    id: number;
    productName: string;
    movementType: string;
    quantityChange: number;
    newQuantity: number;
    reason: string;
    createdAt: string;
  }>;
  dailySeries: Array<{ label: string; sales: number; expenses: number; repayments: number }>;
}

interface ChatMessage {
  role: 'user' | 'assistant';
  text: string;
  supportingFacts?: string[];
  recommendations?: Array<{ title: string; reason: string; supportingData: string }>;
  dataGaps?: string[];
}

const SUGGESTED_QUESTIONS = [
  'What did I sell most this month?',
  'Which products should I buy more of?',
  'Which products are slow-moving or not selling well?',
  'What is my monthly profit?',
  'Which items are currently low in stock?',
  'Why did profit change this month compared to sales?',
  'How can I improve my shop sales?',
];

export const ShopAnalysisPage: React.FC = () => {
  const { user } = useAuth();
  const { settings: voiceSettings, speak, reducedMotion, reportError } = useVoice();
  const [fromDate, setFromDate] = useState(() =>
    new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10)
  );
  const [toDate, setToDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [data, setData] = useState<AnalysisOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<AnalysisOverviewResponse>(
        `/api/analysis/overview?from=${encodeURIComponent(fromDate)}&to=${encodeURIComponent(toDate)}`
      );
      setData(res);
    } catch (err) {
      reportError(err, 'shop_analysis', loadOverview);
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate, reportError]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const sendQuestion = async (textToAsk?: string) => {
    const clean = (textToAsk ?? question).trim();
    if (!clean || asking) return;
    if (!textToAsk) setQuestion('');

    setMessages((prev) => [...prev, { role: 'user', text: clean }]);
    setAsking(true);
    try {
      const lang = (voiceSettings.language || user?.preferredLanguage || 'en').split('-')[0];
      const res = await apiRequest<{
        reply: string;
        supportingFacts?: string[];
        verifiedFactsCited?: string[];
        recommendations?: Array<{ title: string; reason: string; supportingData: string }>;
        dataGaps?: string[];
        followUpSuggestions?: string[];
      }>('/api/analysis/chat', {
        method: 'POST',
        body: JSON.stringify({ question: clean, language: lang, from: fromDate, to: toDate }),
      });

      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: res.reply,
          supportingFacts: res.supportingFacts || res.verifiedFactsCited,
          recommendations: res.recommendations,
          dataGaps: res.dataGaps || res.followUpSuggestions,
        },
      ]);
      if (voiceSettings.assistantVoiceEnabled && !voiceSettings.muted && res.reply) {
        speak(res.reply, { language: lang });
      }
    } catch (err) {
      reportError(err, 'analysis_chat', () => sendQuestion(clean));
    } finally {
      setAsking(false);
    }
  };

  const m = data?.metrics;

  return (
    <div className="space-y-6">
      {/* Filter Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Verified Shop Business Intelligence
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            All metrics distinguish gross revenue, COGS, stock purchases, and operating expenses
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <Calendar className="w-4 h-4 text-slate-400" />
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <span className="text-slate-400">to</span>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <button
            type="button"
            onClick={loadOverview}
            className="px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white dark:bg-sky-500 dark:text-slate-950 font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {loading && !data ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
              className="h-24 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse"
            />
          ))}
        </div>
      ) : m ? (
        <>
          {/* Verified SQL Financial KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 ksai-card-hover">
              <div className="text-xs text-slate-500 dark:text-slate-400">Period Sales</div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                {formatINR(m.totalSales)}
              </div>
              <div className="mt-1 text-xs text-slate-500 tabular-nums">
                {m.totalItemsSold} units sold · Week: {formatINR(m.weeklySales)}
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 ksai-card-hover">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Stock Purchases (Restocks)
              </div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                {formatINR(m.totalPurchases)}
              </div>
              <div className="mt-1 text-xs text-slate-500 tabular-nums">
                {m.restockUnits} units added · COGS: {formatINR(m.cogs)}
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 ksai-card-hover">
              <div className="text-xs text-slate-500 dark:text-slate-400">Operating Expenses</div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-amber-600 dark:text-amber-400">
                {formatINR(m.totalExpenses)}
              </div>
              <div className="mt-1 text-xs text-slate-500 tabular-nums">
                Monthly Revenue: {formatINR(m.monthlyRevenue)}
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 ksai-card-hover">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Estimated Net Profit
              </div>
              <div
                className={`mt-1 text-2xl font-bold tabular-nums ${
                  m.estimatedNetProfit >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {formatINR(m.estimatedNetProfit)}
              </div>
              <div className="mt-1 text-xs text-slate-500 tabular-nums">
                Gross: {formatINR(m.estimatedGrossProfit)}{' '}
                {!m.profitDataComplete ? '(some items lack purchase cost)' : ''}
              </div>
            </div>
          </div>

          {/* Charts + AI Conversational Business Assistant */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 space-y-6">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-sky-600" />
                    Daily Sales, Expenses & Udhaar Repayments
                  </h3>
                  <span className="text-xs text-slate-500 tabular-nums">
                    Credit Due: {formatINR(m.outstandingCredit)} · Collected:{' '}
                    {formatINR(m.customerRepayments)}
                  </span>
                </div>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={data.dailySeries}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                      <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Area
                        type="monotone"
                        dataKey="sales"
                        name="Sales (INR)"
                        stroke="#0EA5E9"
                        fill="#0EA5E9"
                        fillOpacity={0.18}
                        isAnimationActive={!reducedMotion}
                      />
                      <Area
                        type="monotone"
                        dataKey="expenses"
                        name="Expenses (INR)"
                        stroke="#EA580C"
                        fill="#EA580C"
                        fillOpacity={0.12}
                        isAnimationActive={!reducedMotion}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
                  Expenses by Category
                </h3>
                {data.expenseByCategory.length === 0 ? (
                  <p className="text-xs text-slate-500 py-6 text-center">
                    No expenses logged in the selected date range.
                  </p>
                ) : (
                  <div className="h-52">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={data.expenseByCategory}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                        <XAxis dataKey="category" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar
                          dataKey="total"
                          name="Amount (INR)"
                          fill="#0B1F3A"
                          radius={[4, 4, 0, 0]}
                          isAnimationActive={!reducedMotion}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            </div>

            {/* Conversational AI Business Assistant */}
            <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col h-[580px]">
              <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#7C3AED]" />
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      AI Shop Performance Assistant
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Grounded in live SQL metrics, Shop Profile &amp; separated Historical Records
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto py-3 space-y-3">
                {messages.length === 0 ? (
                  <div className="space-y-3">
                    <div className="p-3.5 rounded-xl bg-[#F4F8FC] dark:bg-[#071120] border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      Ask about profit trends, best-sellers, slow-moving stock, customer udhaar, or
                      how to use any KSAI tool. Every suggestion cites supporting shop numbers.
                    </div>
                    <div className="space-y-2">
                      {SUGGESTED_QUESTIONS.map((q) => (
                        <button
                          key={q}
                          type="button"
                          onClick={() => sendQuestion(q)}
                          className="w-full text-left px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-sky-400 text-xs text-slate-700 dark:text-slate-200 cursor-pointer"
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  messages.map((msg, idx) => (
                    <div
                      key={idx}
                      className={`p-3.5 rounded-xl text-xs space-y-2 ${
                        msg.role === 'user'
                          ? 'bg-[#0B1F3A] text-white ml-6'
                          : 'bg-[#F4F8FC] dark:bg-[#071120] border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 mr-4'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold flex items-center gap-1.5">
                          {msg.role === 'assistant' && <Bot className="w-3.5 h-3.5 text-[#7C3AED]" />}
                          {msg.role === 'user' ? 'You' : 'KSAI Analyst'}
                        </span>
                        {msg.role === 'assistant' && (
                          <button
                            type="button"
                            onClick={() => speak(msg.text, { forceUnmuted: true })}
                            className="text-sky-700 dark:text-sky-400 hover:underline flex items-center gap-1 cursor-pointer"
                          >
                            <Volume2 className="w-3 h-3" /> Hear
                          </button>
                        )}
                      </div>
                      <p className="leading-relaxed whitespace-pre-line">{msg.text}</p>
                      {msg.supportingFacts && msg.supportingFacts.length > 0 && (
                        <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                          <div className="font-semibold text-[11px] text-slate-500">
                            Supporting Data
                          </div>
                          <ul className="list-disc pl-4 mt-1 space-y-0.5 text-[11px]">
                            {msg.supportingFacts.map((f, i) => (
                              <li key={i}>{f}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {msg.recommendations && msg.recommendations.length > 0 && (
                        <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
                          <div className="font-semibold text-[11px] text-sky-700 dark:text-sky-400">
                            Actionable Suggestions
                          </div>
                          {msg.recommendations.map((rec, i) => (
                            <div key={i} className="text-[11px]">
                              <span className="font-semibold">{rec.title}:</span> {rec.reason} (
                              {rec.supportingData})
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))
                )}
                {asking && (
                  <div className="p-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs text-slate-500">
                    Analyzing verified ledger records...
                  </div>
                )}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  sendQuestion();
                }}
                className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2"
              >
                <input
                  type="text"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="Ask about sales, stock, profit, or expenses..."
                  className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
                <button
                  type="submit"
                  disabled={asking || !question.trim()}
                  className="px-3.5 py-2 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-semibold flex items-center gap-1 disabled:opacity-50 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            </div>
          </div>

          {/* Best Selling, Slow Moving & Stock Trends */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
                Best-Selling Products
              </h3>
              {data.bestSellingProducts.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">No sales items yet.</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs tabular-nums">
                  {data.bestSellingProducts.map((p) => (
                    <div key={p.name} className="py-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-medium text-slate-900 dark:text-white truncate">
                          {p.name}
                        </div>
                        <div className="text-slate-500">{p.unitsSold} units sold</div>
                      </div>
                      <div className="font-semibold text-emerald-600 dark:text-emerald-400">
                        {formatINR(p.revenue)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
                Slow-Moving Products
              </h3>
              {data.slowMovingProducts.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">No inventory records.</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs tabular-nums">
                  {data.slowMovingProducts.map((p) => (
                    <div key={p.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-medium text-slate-900 dark:text-white truncate">
                          {p.name}
                        </div>
                        <div className="text-slate-500">
                          Stock: {p.currentStock} {p.unit}
                        </div>
                      </div>
                      <div className="font-mono text-amber-600 dark:text-amber-400">
                        {p.unitsSold} sold
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
                Recent Stock Trends
              </h3>
              {data.stockTrends.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">No stock movements logged.</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs tabular-nums max-h-72 overflow-y-auto">
                  {data.stockTrends.map((mv) => (
                    <div key={mv.id} className="py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-medium text-slate-900 dark:text-white truncate">
                          {mv.productName}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {mv.movementType} · {formatDateTime(mv.createdAt)}
                        </div>
                      </div>
                      <div
                        className={`font-mono font-semibold shrink-0 ${
                          mv.quantityChange >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {mv.quantityChange >= 0 ? `+${mv.quantityChange}` : mv.quantityChange}
                      </div>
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
