import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Edit3,
  FileText,
  History,
  Search,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { useVoice } from '../context/VoiceContext';

interface ConvItem {
  id: number;
  channel: string;
  language: string;
  userPrompt: string;
  assistantReply: string;
  intent: string;
  contextSummary: string | null;
  userCorrectionNote: string | null;
  actionExecuted: boolean;
  createdAt: string;
}

interface ReportItem {
  id: number;
  reportType: string;
  periodLabel: string;
  periodStart: string | null;
  periodEnd: string | null;
  language: string;
  summaryText: string;
  aiInsights: Record<string, any>;
  createdAt: string;
}

interface ActivityItem {
  id: number;
  activityType: string;
  summary: string;
  createdAt: string;
}

export const AiHistoryPage: React.FC = () => {
  const { reportError, speak } = useVoice();
  const [tab, setTab] = useState<'conversations' | 'reports' | 'activities'>('conversations');
  const [search, setSearch] = useState('');
  const [channelFilter, setChannelFilter] = useState('all');

  const [conversations, setConversations] = useState<ConvItem[]>([]);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [editingId, setEditingId] = useState<number | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [viewingReport, setViewingReport] = useState<ReportItem | null>(null);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{
        conversations: ConvItem[];
        reports: ReportItem[];
        activities: ActivityItem[];
      }>(
        `/api/ai/history?q=${encodeURIComponent(search)}&channel=${encodeURIComponent(channelFilter)}`
      );
      setConversations(res.conversations || []);
      setReports(res.reports || []);
      setActivities(res.activities || []);
    } catch (err) {
      reportError(err, 'ai_history', loadHistory);
    } finally {
      setLoading(false);
    }
  }, [search, channelFilter, reportError]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const handleSaveNote = async (id: number) => {
    try {
      await apiRequest(`/api/ai/history/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ userCorrectionNote: noteDraft }),
      });
      setEditingId(null);
      await loadHistory();
    } catch (err) {
      reportError(err, 'ai_history_edit');
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await apiRequest(`/api/ai/history/${id}`, { method: 'DELETE' });
      setConversations((prev) => prev.filter((c) => c.id !== id));
    } catch (err) {
      reportError(err, 'ai_history_delete');
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('conversations')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
              tab === 'conversations'
                ? 'bg-[#0B1F3A] text-white dark:bg-sky-500 dark:text-slate-950'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            AI Conversations ({conversations.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('reports')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
              tab === 'reports'
                ? 'bg-[#0B1F3A] text-white dark:bg-sky-500 dark:text-slate-950'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            Saved Reports ({reports.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('activities')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
              tab === 'activities'
                ? 'bg-[#0B1F3A] text-white dark:bg-sky-500 dark:text-slate-950'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            Shop Activity Timeline ({activities.length})
          </button>
        </div>

        {tab === 'conversations' && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search AI history..."
                className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />
            </div>
            <select
              value={channelFilter}
              onChange={(e) => setChannelFilter(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            >
              <option value="all">All Channels</option>
              <option value="voice">Voice Assistant</option>
              <option value="analysis">Shop Analysis Chat</option>
            </select>
          </div>
        )}
      </div>

      {loading ? (
        <div className="h-48 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse" />
      ) : tab === 'conversations' ? (
        conversations.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-xs text-slate-500">
            No matching AI conversations found. Talk to Voice AI or ask a question in Shop Analysis.
          </div>
        ) : (
          <div className="space-y-3">
            {conversations.map((item) => (
              <div
                key={item.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span>
                    {item.channel.toUpperCase()} · {item.intent} · Lang: {item.language.toUpperCase()}
                    {item.contextSummary ? ` · ${item.contextSummary}` : ''}
                  </span>
                  <div className="flex items-center gap-3">
                    <span className="tabular-nums">{formatDateTime(item.createdAt)}</span>
                    <button
                      type="button"
                      onClick={() => speak(item.assistantReply, { language: item.language, forceUnmuted: true })}
                      className="text-sky-700 dark:text-sky-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Volume2 className="w-3.5 h-3.5" /> Speak
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(item.id);
                        setNoteDraft(item.userCorrectionNote || '');
                      }}
                      className="text-slate-600 dark:text-slate-300 hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" /> Note
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(item.id)}
                      className="text-rose-600 dark:text-rose-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Delete
                    </button>
                  </div>
                </div>

                <div className="font-semibold text-slate-900 dark:text-white">
                  You: “{item.userPrompt}”
                </div>
                <div className="text-slate-600 dark:text-slate-300 leading-relaxed">
                  KSAI: {item.assistantReply}
                </div>

                {item.userCorrectionNote && editingId !== item.id && (
                  <div className="p-2.5 rounded-lg bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 text-sky-900 dark:text-sky-200">
                    <span className="font-semibold">Correction / Clarification Note:</span>{' '}
                    {item.userCorrectionNote}
                  </div>
                )}

                {editingId === item.id && (
                  <div className="pt-2 flex items-center gap-2">
                    <input
                      type="text"
                      value={noteDraft}
                      onChange={(e) => setNoteDraft(e.target.value)}
                      placeholder="Add correction or context note for future AI chats..."
                      className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => handleSaveNote(item.id)}
                      className="px-3 py-1.5 rounded-lg bg-sky-600 text-white font-semibold cursor-pointer"
                    >
                      Save Note
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )
      ) : tab === 'reports' ? (
        reports.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-xs text-slate-500">
            No saved weekly or monthly analysis reports yet. Generate one from Weekly or Monthly
            Analysis.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {reports.map((rep) => (
              <div
                key={rep.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2 text-xs"
              >
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span className="font-semibold uppercase text-sky-700 dark:text-sky-400">
                    {rep.reportType} Report
                  </span>
                  <span className="tabular-nums">{formatDateTime(rep.createdAt)}</span>
                </div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {rep.periodLabel}
                </h3>
                <p className="text-slate-600 dark:text-slate-300 line-clamp-3 leading-relaxed">
                  {rep.summaryText}
                </p>
                <button
                  type="button"
                  onClick={() => setViewingReport(rep)}
                  className="text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
                >
                  Open Full Report →
                </button>
              </div>
            ))}
          </div>
        )
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          {activities.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              No shop activity records logged yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {activities.map((act) => (
                <div key={act.id} className="px-5 py-3 flex items-center justify-between gap-4">
                  <div>
                    <div className="font-medium text-slate-900 dark:text-white">{act.summary}</div>
                    <div className="text-[11px] font-mono text-slate-500">{act.activityType}</div>
                  </div>
                  <div className="text-[11px] text-slate-400 tabular-nums shrink-0">
                    {formatDateTime(act.createdAt)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {viewingReport && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="max-w-2xl w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs uppercase font-semibold text-sky-700 dark:text-sky-400">
                  {viewingReport.reportType} Analysis Report
                </div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                  {viewingReport.periodLabel}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setViewingReport(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
              {viewingReport.summaryText}
            </p>
            {Array.isArray(viewingReport.aiInsights?.wins) && (
              <div className="text-xs">
                <div className="font-semibold text-emerald-700 dark:text-emerald-400 mb-1">Wins</div>
                <ul className="list-disc pl-4 space-y-1">
                  {viewingReport.aiInsights.wins.map((w: string, i: number) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </div>
            )}
            {Array.isArray(viewingReport.aiInsights?.nextPeriodActions) && (
              <div className="text-xs">
                <div className="font-semibold text-sky-700 dark:text-sky-400 mb-1">
                  Recommended Actions
                </div>
                <ul className="list-disc pl-4 space-y-1">
                  {viewingReport.aiInsights.nextPeriodActions.map((a: any, i: number) => (
                    <li key={i}>
                      <span className="font-semibold">{a.action}:</span> {a.reason} (
                      {a.supportingData})
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
