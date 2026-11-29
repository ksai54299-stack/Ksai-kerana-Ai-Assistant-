import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, Lightbulb, RefreshCw } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { useVoice } from '../context/VoiceContext';

interface RecommendationItem {
  id: number;
  severity: 'important' | 'attention_required' | 'informational';
  category: string;
  title: string;
  description: string;
  reason: string;
  supportingData: string;
  reportingPeriod: string;
  isReviewed: boolean;
  reviewedAt: string | null;
  createdAt: string;
}

export const RecommendationsPage: React.FC = () => {
  const { reportError, speak } = useVoice();
  const [items, setItems] = useState<RecommendationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadRecommendations = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await apiRequest<RecommendationItem[]>('/api/recommendations');
      setItems(rows);
    } catch (err) {
      reportError(err, 'recommendations', loadRecommendations);
    } finally {
      setLoading(false);
    }
  }, [reportError]);

  useEffect(() => {
    loadRecommendations();
  }, [loadRecommendations]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      const rows = await apiRequest<RecommendationItem[]>('/api/recommendations/refresh', {
        method: 'POST',
      });
      setItems(rows);
    } catch (err) {
      reportError(err, 'recommendations_refresh');
    } finally {
      setRefreshing(false);
    }
  };

  const toggleReviewed = async (item: RecommendationItem) => {
    try {
      const updated = await apiRequest<RecommendationItem>(
        `/api/recommendations/${item.id}/review`,
        {
          method: 'PUT',
          body: JSON.stringify({ isReviewed: !item.isReviewed }),
        }
      );
      setItems((prev) => prev.map((x) => (x.id === item.id ? updated : x)));
    } catch (err) {
      reportError(err, 'recommendations_review');
    }
  };

  const groups: Array<{
    key: RecommendationItem['severity'];
    label: string;
    tone: string;
    icon: React.FC<{ className?: string }>;
  }> = [
    {
      key: 'important',
      label: 'Important — Priority Actions',
      tone: 'text-rose-700 dark:text-rose-400',
      icon: AlertTriangle,
    },
    {
      key: 'attention_required',
      label: 'Attention Required',
      tone: 'text-amber-700 dark:text-amber-400',
      icon: Lightbulb,
    },
    {
      key: 'informational',
      label: 'Informational Insights',
      tone: 'text-sky-700 dark:text-sky-400',
      icon: Info,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Smart Business Recommendations
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Every recommendation includes its business reason, supporting data, and reporting period
          </p>
        </div>
        <button
          type="button"
          disabled={refreshing}
          onClick={handleRefresh}
          className="px-4 py-2 rounded-lg bg-[#0B1F3A] hover:bg-[#132E53] dark:bg-sky-500 dark:text-slate-950 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          {refreshing ? 'Recalculating...' : 'Refresh Recommendations'}
        </button>
      </div>

      {loading ? (
        <div className="h-48 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse" />
      ) : (
        <div className="space-y-6">
          {groups.map((grp) => {
            const list = items.filter((i) => i.severity === grp.key);
            if (list.length === 0) return null;
            const Icon = grp.icon;
            return (
              <section key={grp.key} className="space-y-3">
                <h3 className={`text-sm font-bold flex items-center gap-2 ${grp.tone}`}>
                  <Icon className="w-4 h-4" />
                  <span>{grp.label}</span>
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {list.map((rec) => (
                    <div
                      key={rec.id}
                      className={`bg-white dark:bg-slate-900 border rounded-xl p-5 space-y-3 text-xs ${
                        rec.isReviewed
                          ? 'border-slate-200 dark:border-slate-800 opacity-75'
                          : 'border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                            {rec.category.toUpperCase()} · {rec.reportingPeriod}
                          </div>
                          <h4 className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                            {rec.title}
                          </h4>
                        </div>
                        <button
                          type="button"
                          onClick={() => toggleReviewed(rec)}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer ${
                            rec.isReviewed
                              ? 'border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30'
                              : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                          }`}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {rec.isReviewed ? 'Reviewed' : 'Mark Reviewed'}
                        </button>
                      </div>

                      <p className="text-slate-700 dark:text-slate-200 leading-relaxed">
                        {rec.description}
                      </p>

                      <div className="p-3 rounded-lg bg-[#F4F8FC] dark:bg-[#071120] border border-slate-200 dark:border-slate-800 space-y-1">
                        <div>
                          <span className="font-semibold text-slate-900 dark:text-white">
                            Reason:
                          </span>{' '}
                          <span className="text-slate-600 dark:text-slate-300">{rec.reason}</span>
                        </div>
                        <div>
                          <span className="font-semibold text-slate-900 dark:text-white">
                            Supporting Data:
                          </span>{' '}
                          <span className="text-slate-600 dark:text-slate-300 tabular-nums">
                            {rec.supportingData}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-slate-400">
                        <button
                          type="button"
                          onClick={() =>
                            speak(`${rec.title}. ${rec.description}`, { forceUnmuted: true })
                          }
                          className="text-sky-700 dark:text-sky-400 font-medium hover:underline cursor-pointer"
                        >
                          Hear Advice
                        </button>
                        {rec.reviewedAt && (
                          <span>Reviewed {formatDateTime(rec.reviewedAt)}</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
};
