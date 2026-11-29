import React, { useCallback, useEffect, useRef, useState } from 'react';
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
import {
  Activity,
  BarChart3,
  BrainCircuit,
  Database,
  Download,
  FileSpreadsheet,
  FileText,
  LogOut,
  RefreshCw,
  Save,
  Search,
  Server,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Store,
  Upload,
  UserCheck,
  Users,
  Volume2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useVoice } from '../context/VoiceContext';
import { apiRequest } from '../lib/api';
import { formatDateShort, formatDateTime, formatINR, LANGUAGES } from '../lib/format';
import type {
  AppPage,
  HistoricalAiInsight,
  HistoricalUploadRecord,
  ShopkeeperExtendedProfile,
} from '../types';

interface FounderOverview {
  founder: string;
  metrics: {
    totalShopkeepers: number;
    totalShops: number;
    activeShops: number;
    totalCashiers: number;
    totalTransactions: number;
    totalPlatformGmv: number;
    totalAiCalls: number;
    totalEstimatedTokens: number;
    errorCount: number;
  };
  registrationSeries: Array<{ date: string; users: number }>;
  aiLanguageBreakdown: Array<{ language: string; count: number }>;
  shops: Array<{
    id: number;
    ownerUserId: number;
    name: string;
    location: string;
    phone: string;
    gstNumber: string | null;
    isActive: boolean;
    createdAt: string;
  }>;
  users: Array<{
    id: number;
    fullName: string;
    email: string;
    mobile: string | null;
    role: string;
    preferredLanguage: string;
    isActive: boolean;
    lastLoginAt: string | null;
    createdAt: string;
  }>;
  auditLogs: Array<{
    id: number;
    actorEmail: string | null;
    action: string;
    resourceType: string | null;
    status: string;
    createdAt: string;
  }>;
  health: {
    database: string;
    geminiModel: string;
    uptimeSeconds: number;
    memoryMb: number;
  };
}

interface UserActivitiesPayload {
  user: {
    id: number;
    fullName: string;
    email: string;
    mobile: string | null;
    role: string;
    preferredLanguage: string;
    isActive: boolean;
    lastLoginAt: string | null;
    createdAt: string;
  };
  shop: { id: number; name: string; location: string; isActive: boolean } | null;
  counts: {
    sales: number;
    products: number;
    customers: number;
    expenses: number;
    voiceCommands: number;
    errorsLogged: number;
  };
  loginHistory: Array<{
    id: number;
    provider: string;
    status: string;
    userAgent: string;
    createdAt: string;
  }>;
  activities: Array<{
    id: number;
    activityType: string;
    summary: string;
    createdAt: string;
  }>;
  errorLogs: Array<{
    id: number;
    errorCategory: string;
    simpleExplanation: string;
    language: string;
    createdAt: string;
  }>;
}

interface FounderWorkspaceData {
  shopkeeperProfiles: ShopkeeperExtendedProfile[];
  perShopAnalytics: Array<{
    shopId: number;
    shopCode: string;
    shopName: string;
    location: string;
    ownerName: string;
    mobile: string;
    isActive: boolean;
    totalSales: number;
    ordersCount: number;
    totalPurchases: number;
    totalExpenses: number;
    productsCount: number;
    lowStockCount: number;
    confirmedHistoricalUploads: number;
  }>;
  historicalUploads: HistoricalUploadRecord[];
  aiBusinessInsights: HistoricalAiInsight[];
  businessAnalysisReports: Array<{
    id: number;
    shopId: number;
    reportType: string;
    periodLabel: string;
    startDate: string;
    endDate: string;
    aiSummary: Record<string, any>;
    createdAt: string;
  }>;
  loginActivity: Array<{
    id: number;
    userId: number | null;
    email: string;
    provider: string;
    status: string;
    userAgent: string;
    createdAt: string;
  }>;
  databaseSummary: {
    users: number;
    shops: number;
    shopkeeperProfiles: number;
    products: number;
    sales: number;
    purchases: number;
    customers: number;
    expenses: number;
    historicalUploads: number;
    historicalTransactions: number;
    aiBusinessInsights: number;
  };
}

export type FounderSection =
  | 'console'
  | 'dashboard'
  | 'shopkeepers'
  | 'analytics'
  | 'shops'
  | 'reports'
  | 'historical'
  | 'ai'
  | 'users'
  | 'database'
  | 'activities'
  | 'profile'
  | 'voice'
  | 'platform';

const SECTION_TO_PAGE: Record<FounderSection, AppPage> = {
  console: 'founder',
  dashboard: 'founder',
  shopkeepers: 'founder_shopkeepers',
  analytics: 'founder_analytics',
  shops: 'founder_shops',
  reports: 'founder_reports',
  historical: 'founder_historical',
  ai: 'founder_ai',
  users: 'founder_users',
  database: 'founder_database',
  activities: 'founder_activities',
  profile: 'founder_profile',
  voice: 'founder_voice',
  platform: 'founder_settings',
};

const formatAccountEmail = (email?: string | null, mobile?: string | null) => {
  if (!email) return mobile || '—';
  if (email.endsWith('@phone.ksai.local')) {
    return mobile ? `Mobile-only (${mobile})` : 'Mobile-only login';
  }
  return email;
};

export const FounderAdminPage: React.FC<{
  section?: FounderSection;
  onNavigatePage?: (page: AppPage) => void;
  onLoggedOut?: () => void;
}> = ({ section = 'dashboard', onNavigatePage, onLoggedOut }) => {
  const { user, logout } = useAuth();
  const { availableVoices, previewVoice, refreshVoiceSettings, reportError } = useVoice();

  const [activeSection, setActiveSection] = useState<FounderSection>(section);
  useEffect(() => {
    setActiveSection(section);
  }, [section]);

  const selectSection = useCallback(
    (next: FounderSection) => {
      setActiveSection(next);
      onNavigatePage?.(SECTION_TO_PAGE[next]);
    },
    [onNavigatePage]
  );

  const [data, setData] = useState<FounderOverview | null>(null);
  const [workspaceData, setWorkspaceData] = useState<FounderWorkspaceData | null>(null);
  const [backupDownloading, setBackupDownloading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [dirTab, setDirTab] = useState<'shops' | 'users' | 'logs'>('shops');
  const [userSearch, setUserSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');

  // Individual User Activities
  const [selectedUserId, setSelectedUserId] = useState<number | null>(null);
  const [actFilterType, setActFilterType] = useState('all');
  const [actFrom, setActFrom] = useState('');
  const [actTo, setActTo] = useState('');
  const [userActivityData, setUserActivityData] = useState<UserActivitiesPayload | null>(null);
  const [loadingActivities, setLoadingActivities] = useState(false);

  // Founder Profile
  const [fpName, setFpName] = useState('Sai Krish (KSAI)');
  const [fpTitle, setFpTitle] = useState('Founder & Chief Architect, KSAI');
  const [fpBio, setFpBio] = useState('');
  const [fpEmail, setFpEmail] = useState('');
  const [fpPhone, setFpPhone] = useState('');
  const [fpDesc, setFpDesc] = useState('');
  const [fpPhoto, setFpPhoto] = useState('');
  const [fpSaving, setFpSaving] = useState(false);
  const [fpMsg, setFpMsg] = useState('');
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  // Founder Voice Control Center (Personal vs Platform Default)
  const [voiceTab, setVoiceTab] = useState<'personal' | 'platform'>('platform');
  const [personalVoice, setPersonalVoice] = useState<any>(null);
  const [platformVoice, setPlatformVoice] = useState<any>(null);
  const [voiceSaving, setVoiceSaving] = useState(false);
  const [voiceMsg, setVoiceMsg] = useState('');

  // Platform Settings & Error Logs
  const [platGeneral, setPlatGeneral] = useState<any>(null);
  const [platErrorLogs, setPlatErrorLogs] = useState<any[]>([]);
  const [platSaving, setPlatSaving] = useState(false);
  const [platMsg, setPlatMsg] = useState('');

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [res, ws] = await Promise.all([
        apiRequest<FounderOverview>('/api/founder/overview'),
        apiRequest<FounderWorkspaceData>('/api/founder/workspace-data'),
      ]);
      setData(res);
      setWorkspaceData(ws);
      if (!selectedUserId && res.users.length > 0) {
        const nonSelf = res.users.find((u) => u.id !== user?.id) || res.users[0];
        setSelectedUserId(nonSelf.id);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load Founder Admin console.');
    } finally {
      setLoading(false);
    }
  }, [selectedUserId, user?.id]);

  useEffect(() => {
    if (user?.role === 'founder_admin') {
      loadOverview();
    }
  }, [user?.role, loadOverview]);

  const loadSelectedUserActivities = useCallback(async () => {
    if (!selectedUserId) return;
    setLoadingActivities(true);
    try {
      const res = await apiRequest<UserActivitiesPayload>(
        `/api/founder/users/${selectedUserId}/activities?type=${encodeURIComponent(
          actFilterType
        )}&from=${encodeURIComponent(actFrom)}&to=${encodeURIComponent(actTo)}`
      );
      setUserActivityData(res);
    } catch (err) {
      reportError(err, 'founder_activities');
    } finally {
      setLoadingActivities(false);
    }
  }, [selectedUserId, actFilterType, actFrom, actTo, reportError]);

  useEffect(() => {
    if (activeSection === 'activities' && user?.role === 'founder_admin' && selectedUserId) {
      loadSelectedUserActivities();
    }
  }, [activeSection, user?.role, selectedUserId, loadSelectedUserActivities]);

  useEffect(() => {
    if (user?.role !== 'founder_admin') return;
    if (activeSection === 'profile') {
      apiRequest('/api/founder/profile')
        .then((p) => {
          setFpName(p.displayName || 'Sai Krish (KSAI)');
          setFpTitle(p.title || 'Founder & Chief Architect, KSAI');
          setFpBio(p.biography || '');
          setFpEmail(p.contactEmail || '');
          setFpPhone(p.contactPhone || '');
          setFpDesc(p.founderDescription || '');
          setFpPhoto(p.photoDataUrl || '');
        })
        .catch(() => {});
    } else if (activeSection === 'voice') {
      apiRequest('/api/founder/voice-settings')
        .then((v) => {
          setPersonalVoice(v.founderPersonal);
          setPlatformVoice(v.platformDefaults);
        })
        .catch(() => {});
    } else if (activeSection === 'platform') {
      apiRequest('/api/founder/platform-settings')
        .then((p) => {
          setPlatGeneral(p.general);
          setPlatErrorLogs(p.assistantErrorLogs || []);
        })
        .catch(() => {});
    }
  }, [activeSection, user?.role]);

  const handleToggleShop = async (shopId: number) => {
    try {
      await apiRequest(`/api/founder/shops/${shopId}/toggle`, { method: 'PUT' });
      await loadOverview();
    } catch (err: any) {
      setError(err?.message || 'Failed to update shop status.');
    }
  };

  const handleToggleUser = async (userId: number) => {
    try {
      await apiRequest(`/api/founder/users/${userId}/toggle`, { method: 'PUT' });
      await loadOverview();
      if (selectedUserId === userId) await loadSelectedUserActivities();
    } catch (err: any) {
      setError(err?.message || 'Failed to update user status.');
    }
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      reportError('Please select a JPEG, PNG, or WebP photo.', 'image_upload');
      return;
    }
    if (file.size > 1.4 * 1024 * 1024) {
      reportError('Founder photo must be under 1.4 MB.', 'image_upload');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setFpPhoto(String(reader.result || ''));
    reader.readAsDataURL(file);
  };

  const handleSaveFounderProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setFpSaving(true);
    setFpMsg('');
    try {
      await apiRequest('/api/founder/profile', {
        method: 'PUT',
        body: JSON.stringify({
          displayName: fpName,
          title: fpTitle,
          biography: fpBio,
          contactEmail: fpEmail,
          contactPhone: fpPhone,
          founderDescription: fpDesc,
          photoDataUrl: fpPhoto,
        }),
      });
      setFpMsg('Founder profile saved and reflected on KSAI public home page.');
    } catch (err) {
      reportError(err, 'founder_profile_save');
    } finally {
      setFpSaving(false);
    }
  };

  const handleSaveVoiceScope = async (scope: 'personal' | 'platform') => {
    setVoiceSaving(true);
    setVoiceMsg('');
    try {
      const payload =
        scope === 'platform'
          ? { scope: 'platform', ...platformVoice }
          : { scope: 'personal', ...personalVoice };
      const res = await apiRequest('/api/founder/voice-settings', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      setPersonalVoice(res.founderPersonal);
      setPlatformVoice(res.platformDefaults);
      await refreshVoiceSettings();
      setVoiceMsg(
        scope === 'platform'
          ? 'Platform-wide default voice settings updated (custom user overrides preserved).'
          : 'Founder personal voice preferences saved.'
      );
    } catch (err) {
      reportError(err, 'founder_voice_save');
    } finally {
      setVoiceSaving(false);
    }
  };

  const handleSavePlatformSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setPlatSaving(true);
    setPlatMsg('');
    try {
      const updated = await apiRequest('/api/founder/platform-settings', {
        method: 'PUT',
        body: JSON.stringify(platGeneral),
      });
      setPlatGeneral(updated);
      setPlatMsg('Platform global settings saved.');
    } catch (err) {
      reportError(err, 'founder_platform_save');
    } finally {
      setPlatSaving(false);
    }
  };

  if (user?.role !== 'founder_admin') {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center">
        <ShieldAlert className="w-8 h-8 text-red-500 mx-auto mb-3" />
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">
          Founder Admin Access Required
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          This platform administration console is restricted to verified Founder Admin accounts.
        </p>
      </div>
    );
  }

  const filteredUsers = (data?.users || []).filter((u) => {
    if (roleFilter !== 'all' && u.role !== roleFilter) return false;
    if (!userSearch.trim()) return true;
    const q = userSearch.toLowerCase();
    return (
      u.fullName.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      (u.mobile || '').toLowerCase().includes(q)
    );
  });

  const handleDownloadPlatformBackup = async () => {
    setBackupDownloading(true);
    setError('');
    try {
      const payload = await apiRequest<Record<string, unknown>>('/api/founder/backup');
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ksai-platform-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setError(err?.message || 'Failed to download platform backup.');
    } finally {
      setBackupDownloading(false);
    }
  };

  const shopNameById = new Map<number, string>(
    (data?.shops || []).map((s) => [s.id, s.name])
  );
  const shopCodeById = new Map<number, string>(
    (workspaceData?.perShopAnalytics || []).map((s) => [s.shopId, s.shopCode])
  );

  const isDashboardView = activeSection === 'dashboard' || activeSection === 'console';
  const isSettingsView =
    activeSection === 'platform' || activeSection === 'profile' || activeSection === 'voice';

  return (
    <div className="space-y-6">
      {/* Founder 12-Item Top Navigation Menu */}
      <div className="bg-[#0B1F3A] text-white rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-sky-500/20 flex items-center justify-center text-sky-300">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs text-sky-300 font-medium">
                KSAI Founder Control Center · Sai Krish
              </div>
              <h2 className="text-lg font-bold">Platform Governance, Analytics &amp; AI Controls</h2>
            </div>
          </div>

          <button
            type="button"
            onClick={loadOverview}
            className="px-3 py-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Sync All Data
          </button>
        </div>

        <nav
          aria-label="Founder Top Navigation Menu"
          className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-800"
        >
          {[
            { id: 'dashboard' as FounderSection, label: 'Founder Dashboard', icon: ShieldCheck, active: isDashboardView },
            { id: 'shopkeepers' as FounderSection, label: 'Shopkeepers', icon: UserCheck, active: activeSection === 'shopkeepers' },
            { id: 'analytics' as FounderSection, label: 'Shop Analytics', icon: BarChart3, active: activeSection === 'analytics' },
            { id: 'shops' as FounderSection, label: 'All Shops', icon: Store, active: activeSection === 'shops' },
            { id: 'reports' as FounderSection, label: 'Business Reports', icon: FileText, active: activeSection === 'reports' },
            { id: 'historical' as FounderSection, label: 'Historical Data', icon: FileSpreadsheet, active: activeSection === 'historical' },
            { id: 'ai' as FounderSection, label: 'AI Analysis', icon: BrainCircuit, active: activeSection === 'ai' },
            { id: 'users' as FounderSection, label: 'User Management', icon: Users, active: activeSection === 'users' },
            { id: 'database' as FounderSection, label: 'Database Management', icon: Database, active: activeSection === 'database' },
            { id: 'activities' as FounderSection, label: 'Activity Logs', icon: Activity, active: activeSection === 'activities' },
            { id: 'platform' as FounderSection, label: 'Settings', icon: Sliders, active: isSettingsView },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectSection(item.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                  item.active
                    ? 'bg-sky-500 text-slate-950'
                    : 'bg-slate-800/80 text-slate-200 hover:bg-slate-700'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => logout(onLoggedOut)}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 bg-rose-600/90 hover:bg-rose-600 text-white cursor-pointer ml-auto"
          >
            <LogOut className="w-3.5 h-3.5" />
            Logout
          </button>
        </nav>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* SECTION 1: PLATFORM OVERVIEW */}
      {isDashboardView && (
        <>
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
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                  <div className="text-xs text-slate-500">Registered Shopkeepers</div>
                  <div className="mt-1 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                    {data.metrics.totalShopkeepers}
                  </div>
                  <div className="mt-1 text-xs text-slate-500 tabular-nums">
                    {data.metrics.totalCashiers} Cashier Assistants
                  </div>
                </div>

                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                  <div className="text-xs text-slate-500">Active Kirana Shops</div>
                  <div className="mt-1 text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                    {data.metrics.activeShops} / {data.metrics.totalShops}
                  </div>
                  <div className="mt-1 text-xs text-slate-500">Isolated PostgreSQL tenants</div>
                </div>

                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                  <div className="text-xs text-slate-500">Platform Transactions & GMV</div>
                  <div className="mt-1 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                    {formatINR(data.metrics.totalPlatformGmv)}
                  </div>
                  <div className="mt-1 text-xs text-slate-500 tabular-nums">
                    {data.metrics.totalTransactions} bills processed
                  </div>
                </div>

                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                  <div className="text-xs text-slate-500">AI Voice Usage & Errors</div>
                  <div className="mt-1 text-2xl font-bold tabular-nums text-[#7C3AED] dark:text-violet-400">
                    {data.metrics.totalAiCalls} calls
                  </div>
                  <div className="mt-1 text-xs text-slate-500 tabular-nums">
                    ~{data.metrics.totalEstimatedTokens.toLocaleString('en-IN')} tokens ·{' '}
                    {data.metrics.errorCount} errors
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">
                    14-Day Sign-up Velocity
                  </h3>
                  <div className="h-52">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={data.registrationSeries}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                        <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Area
                          type="monotone"
                          dataKey="users"
                          stroke="#0ea5e9"
                          fill="#0ea5e9"
                          fillOpacity={0.18}
                          name="New Accounts"
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">
                    AI Language Distribution
                  </h3>
                  <div className="h-52">
                    {data.aiLanguageBreakdown.length === 0 ? (
                      <div className="h-full flex items-center justify-center text-xs text-slate-400">
                        No AI interactions logged yet.
                      </div>
                    ) : (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={data.aiLanguageBreakdown}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                          <XAxis dataKey="language" tick={{ fontSize: 11 }} />
                          <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                          <Tooltip />
                          <Bar dataKey="count" fill="#7C3AED" radius={[6, 6, 0, 0]} name="AI Calls" />
                        </BarChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </div>

                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-2">
                      <Server className="w-4 h-4 text-emerald-600" />
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                        Runtime Health
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={loadOverview}
                      className="text-xs text-sky-700 dark:text-sky-400 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" /> Refresh
                    </button>
                  </div>
                  <dl className="space-y-2.5 text-xs">
                    <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                      <dt className="text-slate-500">Cloud SQL PostgreSQL</dt>
                      <dd className="font-semibold text-emerald-600 dark:text-emerald-400">
                        {data.health.database}
                      </dd>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                      <dt className="text-slate-500">Gemini Model</dt>
                      <dd className="font-mono">{data.health.geminiModel}</dd>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                      <dt className="text-slate-500">Uptime</dt>
                      <dd className="tabular-nums">
                        {Math.floor(data.health.uptimeSeconds / 60)}m{' '}
                        {data.health.uptimeSeconds % 60}s
                      </dd>
                    </div>
                    <div className="flex justify-between py-1">
                      <dt className="text-slate-500">Memory RSS</dt>
                      <dd className="tabular-nums">{data.health.memoryMb} MB</dd>
                    </div>
                  </dl>
                </div>
              </div>

              {/* Directory Tabs */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setDirTab('shops')}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                        dirTab === 'shops'
                          ? 'bg-[#0B1F3A] text-white dark:bg-sky-500 dark:text-slate-950'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Store className="w-3.5 h-3.5" />
                      Shops ({data.shops.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setDirTab('users')}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                        dirTab === 'users'
                          ? 'bg-[#0B1F3A] text-white dark:bg-sky-500 dark:text-slate-950'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Users className="w-3.5 h-3.5" />
                      Users ({data.users.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setDirTab('logs')}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                        dirTab === 'logs'
                          ? 'bg-[#0B1F3A] text-white dark:bg-sky-500 dark:text-slate-950'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Audit Logs ({data.auditLogs.length})
                    </button>
                  </div>

                  {dirTab === 'users' && (
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                        <input
                          type="text"
                          value={userSearch}
                          onChange={(e) => setUserSearch(e.target.value)}
                          placeholder="Search name, email, mobile..."
                          className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                      </div>
                      <select
                        value={roleFilter}
                        onChange={(e) => setRoleFilter(e.target.value)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      >
                        <option value="all">All Roles</option>
                        <option value="shop_owner">Shop Owners</option>
                        <option value="cashier_assistant">Cashiers</option>
                        <option value="founder_admin">Founder Admin</option>
                      </select>
                    </div>
                  )}
                </div>

                {dirTab === 'shops' && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                        <tr>
                          <th className="px-4 py-3 font-semibold">Shop Name</th>
                          <th className="px-4 py-3 font-semibold">Location</th>
                          <th className="px-4 py-3 font-semibold">Phone</th>
                          <th className="px-4 py-3 font-semibold">GSTIN</th>
                          <th className="px-4 py-3 font-semibold">Created</th>
                          <th className="px-4 py-3 font-semibold">Status</th>
                          <th className="px-4 py-3 font-semibold text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {data.shops.map((s) => (
                          <tr key={s.id}>
                            <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">
                              {s.name}
                            </td>
                            <td className="px-4 py-3">{s.location}</td>
                            <td className="px-4 py-3 tabular-nums">{s.phone}</td>
                            <td className="px-4 py-3 font-mono">{s.gstNumber || '—'}</td>
                            <td className="px-4 py-3">{formatDateShort(s.createdAt)}</td>
                            <td className="px-4 py-3">
                              <span
                                className={`font-semibold ${
                                  s.isActive
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-red-600 dark:text-red-400'
                                }`}
                              >
                                {s.isActive ? 'Active' : 'Suspended'}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right">
                              <button
                                type="button"
                                onClick={() => handleToggleShop(s.id)}
                                className="px-3 py-1 rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium cursor-pointer"
                              >
                                {s.isActive ? 'Suspend' : 'Activate'}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {dirTab === 'users' && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                        <tr>
                          <th className="px-4 py-3 font-semibold">Full Name</th>
                          <th className="px-4 py-3 font-semibold">Email</th>
                          <th className="px-4 py-3 font-semibold">Role</th>
                          <th className="px-4 py-3 font-semibold">Lang</th>
                          <th className="px-4 py-3 font-semibold">Last Login</th>
                          <th className="px-4 py-3 font-semibold">Status</th>
                          <th className="px-4 py-3 font-semibold text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {filteredUsers.map((u) => (
                          <tr key={u.id}>
                            <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">
                              {u.fullName}
                            </td>
                            <td className="px-4 py-3">{formatAccountEmail(u.email, u.mobile)}</td>
                            <td className="px-4 py-3 font-mono">{u.role}</td>
                            <td className="px-4 py-3 uppercase">{u.preferredLanguage}</td>
                            <td className="px-4 py-3">
                              {u.lastLoginAt ? formatDateTime(u.lastLoginAt) : '—'}
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`font-semibold ${
                                  u.isActive
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-red-600 dark:text-red-400'
                                }`}
                              >
                                {u.isActive ? 'Active' : 'Suspended'}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedUserId(u.id);
                                  selectSection('activities');
                                }}
                                className="px-2.5 py-1 rounded-md border border-sky-300 dark:border-sky-800 text-sky-700 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/30 font-medium cursor-pointer"
                              >
                                Inspect Activity
                              </button>
                              {u.id !== user?.id && (
                                <button
                                  type="button"
                                  onClick={() => handleToggleUser(u.id)}
                                  className="px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium cursor-pointer"
                                >
                                  {u.isActive ? 'Suspend' : 'Activate'}
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {dirTab === 'logs' && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                        <tr>
                          <th className="px-4 py-3 font-semibold">Timestamp</th>
                          <th className="px-4 py-3 font-semibold">Actor</th>
                          <th className="px-4 py-3 font-semibold">Action</th>
                          <th className="px-4 py-3 font-semibold">Resource</th>
                          <th className="px-4 py-3 font-semibold">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {data.auditLogs.map((log) => (
                          <tr key={log.id}>
                            <td className="px-4 py-2.5 whitespace-nowrap">
                              {formatDateTime(log.createdAt)}
                            </td>
                            <td className="px-4 py-2.5">{log.actorEmail || 'system'}</td>
                            <td className="px-4 py-2.5 font-mono">{log.action}</td>
                            <td className="px-4 py-2.5">{log.resourceType || '—'}</td>
                            <td className="px-4 py-2.5 font-semibold">{log.status}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          ) : null}
        </>
      )}

      {/* SHOPKEEPERS DIRECTORY (12-FIELD REGISTRATION PROFILES) */}
      {activeSection === 'shopkeepers' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Registered Shopkeepers ({workspaceData?.shopkeeperProfiles.length || 0})
              </h3>
              <p className="text-xs text-slate-500">
                Complete onboarding profiles collected during kirana registration.
              </p>
            </div>
          </div>
          {!workspaceData?.shopkeeperProfiles.length ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No extended shopkeeper profiles registered yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Shop ID</th>
                    <th className="px-4 py-3 font-semibold">Shopkeeper</th>
                    <th className="px-4 py-3 font-semibold">Mobile / Email</th>
                    <th className="px-4 py-3 font-semibold">Address &amp; Town</th>
                    <th className="px-4 py-3 font-semibold">Category &amp; Hours</th>
                    <th className="px-4 py-3 font-semibold">Product Categories</th>
                    <th className="px-4 py-3 font-semibold text-right">Est. Monthly Sales</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {workspaceData.shopkeeperProfiles.map((sk) => (
                    <tr key={sk.id}>
                      <td className="px-4 py-3 font-mono font-semibold text-sky-700 dark:text-sky-400">
                        {sk.shopCode}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {sk.fullName}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {shopNameById.get(sk.shopId) || `Shop #${sk.shopId}`}
                        </div>
                      </td>
                      <td className="px-4 py-3 tabular-nums">
                        <div>{sk.mobile}</div>
                        <div className="text-[11px] text-slate-500">
                          {formatAccountEmail(sk.email, sk.mobile)}
                        </div>
                      </td>
                      <td className="px-4 py-3 max-w-xs">
                        <div>{sk.shopAddress}</div>
                        <div className="text-[11px] text-slate-500">{sk.villageTownCity}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium">{sk.shopCategory}</div>
                        <div className="text-[11px] text-slate-500">
                          {sk.workingHours || '—'} · Opened {sk.openingDate || '—'}
                        </div>
                      </td>
                      <td className="px-4 py-3 max-w-xs text-[11px] text-slate-600 dark:text-slate-300">
                        {(sk.availableCategories || []).join(', ') || '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums">
                        {sk.approxMonthlySales != null ? formatINR(sk.approxMonthlySales) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* PER-SHOP ANALYTICS */}
      {activeSection === 'analytics' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <h3 className="text-base font-bold text-slate-900 dark:text-white mb-1">
              Shop-Wise Sales &amp; Purchases Comparison
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              Live isolated sales, supplier purchases, expenses, and confirmed historical uploads per kirana tenant.
            </p>
            <div className="h-64">
              {!workspaceData?.perShopAnalytics.length ? (
                <div className="h-full flex items-center justify-center text-xs text-slate-400">
                  No shop analytics available yet.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={workspaceData.perShopAnalytics}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                    <XAxis dataKey="shopName" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(val: any) => formatINR(Number(val))} />
                    <Bar dataKey="totalSales" fill="#0ea5e9" radius={[6, 6, 0, 0]} name="Live Sales (INR)" />
                    <Bar dataKey="totalPurchases" fill="#7C3AED" radius={[6, 6, 0, 0]} name="Purchases (INR)" />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Shop ID</th>
                    <th className="px-4 py-3 font-semibold">Shop &amp; Owner</th>
                    <th className="px-4 py-3 font-semibold text-right">Orders</th>
                    <th className="px-4 py-3 font-semibold text-right">Live Sales</th>
                    <th className="px-4 py-3 font-semibold text-right">Purchases</th>
                    <th className="px-4 py-3 font-semibold text-right">Expenses</th>
                    <th className="px-4 py-3 font-semibold text-right">Products / Low Stock</th>
                    <th className="px-4 py-3 font-semibold text-right">Confirmed History</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                  {(workspaceData?.perShopAnalytics || []).map((row) => (
                    <tr key={row.shopId}>
                      <td className="px-4 py-3 font-mono text-sky-700 dark:text-sky-400">
                        {row.shopCode}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {row.shopName}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {row.ownerName} · {row.location}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">{row.ordersCount}</td>
                      <td className="px-4 py-3 text-right font-semibold text-emerald-600 dark:text-emerald-400">
                        {formatINR(row.totalSales)}
                      </td>
                      <td className="px-4 py-3 text-right">{formatINR(row.totalPurchases)}</td>
                      <td className="px-4 py-3 text-right">{formatINR(row.totalExpenses)}</td>
                      <td className="px-4 py-3 text-right">
                        {row.productsCount} ({row.lowStockCount} low)
                      </td>
                      <td className="px-4 py-3 text-right">{row.confirmedHistoricalUploads} uploads</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ALL SHOPS DIRECTORY */}
      {activeSection === 'shops' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                All Kirana Shops ({data?.shops.length || 0})
              </h3>
              <p className="text-xs text-slate-500">
                Inspect unique Shop IDs, tenant locations, GSTIN records, and suspension controls.
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Shop ID</th>
                  <th className="px-4 py-3 font-semibold">Shop Name</th>
                  <th className="px-4 py-3 font-semibold">Location</th>
                  <th className="px-4 py-3 font-semibold">Phone</th>
                  <th className="px-4 py-3 font-semibold">Created</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(data?.shops || []).map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-3 font-mono text-sky-700 dark:text-sky-400">
                      {shopCodeById.get(s.id) || `KSAI-SHOP-${String(s.id).padStart(4, '0')}`}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">
                      {s.name}
                    </td>
                    <td className="px-4 py-3">{s.location}</td>
                    <td className="px-4 py-3 tabular-nums">{s.phone}</td>
                    <td className="px-4 py-3">{formatDateShort(s.createdAt)}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`font-semibold ${
                          s.isActive
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        {s.isActive ? 'Active' : 'Suspended'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleToggleShop(s.id)}
                        className="px-3 py-1 rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium cursor-pointer"
                      >
                        {s.isActive ? 'Suspend' : 'Activate'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* BUSINESS REPORTS DIRECTORY */}
      {activeSection === 'reports' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Platform Business Reports ({workspaceData?.businessAnalysisReports.length || 0})
            </h3>
            <p className="text-xs text-slate-500">
              Weekly &amp; monthly generated shop performance reports across all tenants.
            </p>
          </div>
          {!workspaceData?.businessAnalysisReports.length ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              No saved periodic business analysis reports yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {workspaceData.businessAnalysisReports.map((rep) => (
                <div key={rep.id} className="py-3 flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 max-w-3xl">
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {shopNameById.get(rep.shopId) || `Shop #${rep.shopId}`} · {rep.periodLabel} (
                      {rep.reportType})
                    </div>
                    <div className="text-slate-600 dark:text-slate-300">
                      {String(rep.aiSummary?.executiveSummary || rep.aiSummary?.summary || 'Generated periodic summary')}
                    </div>
                  </div>
                  <div className="text-[11px] text-slate-400 tabular-nums shrink-0">
                    {formatDateTime(rep.createdAt)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* HISTORICAL DATA MONITOR */}
      {activeSection === 'historical' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Historical Business Data Uploads ({workspaceData?.historicalUploads.length || 0})
            </h3>
            <p className="text-xs text-slate-500">
              Monitor uploaded historical spreadsheets, PDFs, CSVs, and images across all shops.
            </p>
          </div>
          {!workspaceData?.historicalUploads.length ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No historical documents uploaded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Shop</th>
                    <th className="px-4 py-3 font-semibold">File</th>
                    <th className="px-4 py-3 font-semibold">Document Type</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold text-right">Raw / Confirmed</th>
                    <th className="px-4 py-3 font-semibold text-right">Uploaded</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                  {workspaceData.historicalUploads.map((up) => (
                    <tr key={up.id}>
                      <td className="px-4 py-3 font-medium">
                        {shopNameById.get(up.shopId) || `Shop #${up.shopId}`}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">
                        {up.fileName}
                      </td>
                      <td className="px-4 py-3">{up.documentType}</td>
                      <td className="px-4 py-3 font-semibold">
                        <span
                          className={
                            up.status === 'confirmed'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : up.status === 'discarded'
                              ? 'text-slate-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }
                        >
                          {up.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {up.rawRowCount} / {up.confirmedRowCount}
                      </td>
                      <td className="px-4 py-3 text-right">{formatDateTime(up.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* AI ANALYSIS MONITOR */}
      {activeSection === 'ai' && (
        <section className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Platform AI Business Recommendations ({workspaceData?.aiBusinessInsights.length || 0})
            </h3>
            <p className="text-xs text-slate-500">
              Latest Gemini-generated Buy / Do Not Buy / Monitor procurement reports saved across shops.
            </p>
          </div>
          {!workspaceData?.aiBusinessInsights.length ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center text-xs text-slate-500">
              No historical AI business recommendation reports generated yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {workspaceData.aiBusinessInsights.map((ins) => (
                <div
                  key={ins.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900 dark:text-white">
                      {shopNameById.get(ins.shopId) || `Shop #${ins.shopId}`}
                    </span>
                    <span className="text-[11px] text-slate-400 tabular-nums">
                      {formatDateTime(ins.createdAt)}
                    </span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    {ins.businessInsights?.summary || 'AI business insight report.'}
                  </p>
                  <div className="grid grid-cols-3 gap-2 tabular-nums">
                    <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 font-semibold">
                      Buy: {ins.productsToBuy?.length || 0}
                    </div>
                    <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 font-semibold">
                      Avoid: {ins.productsNotToBuy?.length || 0}
                    </div>
                    <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300 font-semibold">
                      Monitor: {ins.productsToMonitor?.length || 0}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* USER MANAGEMENT */}
      {activeSection === 'users' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                User Account Management ({filteredUsers.length})
              </h3>
              <p className="text-xs text-slate-500">
                Manage Shop Owners, Cashiers, and Founder accounts across KSAI.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search name, email, mobile..."
                  className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="all">All Roles</option>
                <option value="shop_owner">Shop Owners</option>
                <option value="cashier_assistant">Cashiers</option>
                <option value="founder_admin">Founder Admin</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Full Name</th>
                  <th className="px-4 py-3 font-semibold">Account Login</th>
                  <th className="px-4 py-3 font-semibold">Mobile</th>
                  <th className="px-4 py-3 font-semibold">Role</th>
                  <th className="px-4 py-3 font-semibold">Last Login</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredUsers.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">
                      {u.fullName}
                    </td>
                    <td className="px-4 py-3">{formatAccountEmail(u.email, u.mobile)}</td>
                    <td className="px-4 py-3 tabular-nums">{u.mobile || '—'}</td>
                    <td className="px-4 py-3 font-mono">{u.role}</td>
                    <td className="px-4 py-3">
                      {u.lastLoginAt ? formatDateTime(u.lastLoginAt) : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`font-semibold ${
                          u.isActive
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        {u.isActive ? 'Active' : 'Suspended'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedUserId(u.id);
                          selectSection('activities');
                        }}
                        className="px-2.5 py-1 rounded-md border border-sky-300 dark:border-sky-800 text-sky-700 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/30 font-medium cursor-pointer"
                      >
                        Inspect Activity
                      </button>
                      {u.id !== user?.id && (
                        <button
                          type="button"
                          onClick={() => handleToggleUser(u.id)}
                          className="px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium cursor-pointer"
                        >
                          {u.isActive ? 'Suspend' : 'Activate'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* DATABASE MANAGEMENT & BACKUP */}
      {activeSection === 'database' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Cloud SQL PostgreSQL Database Management
              </h3>
              <p className="text-xs text-slate-500">
                Live record counts across isolated multi-tenant tables plus full JSON snapshot export.
              </p>
            </div>
            <button
              type="button"
              disabled={backupDownloading}
              onClick={handleDownloadPlatformBackup}
              className="px-4 py-2 rounded-lg bg-[#0B1F3A] hover:bg-[#132E53] dark:bg-sky-500 dark:text-slate-950 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <Download className="w-3.5 h-3.5" />
              {backupDownloading ? 'Preparing Backup...' : 'Download Platform Backup (JSON)'}
            </button>
          </div>

          {workspaceData?.databaseSummary && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 text-xs tabular-nums">
              {[
                { label: 'Users', value: workspaceData.databaseSummary.users },
                { label: 'Shops', value: workspaceData.databaseSummary.shops },
                { label: 'Shopkeeper Profiles', value: workspaceData.databaseSummary.shopkeeperProfiles },
                { label: 'Products (Active)', value: workspaceData.databaseSummary.products },
                { label: 'Live Sales Invoices', value: workspaceData.databaseSummary.sales },
                { label: 'Supplier Purchases', value: workspaceData.databaseSummary.purchases },
                { label: 'Customers', value: workspaceData.databaseSummary.customers },
                { label: 'Expenses', value: workspaceData.databaseSummary.expenses },
                { label: 'Historical Uploads', value: workspaceData.databaseSummary.historicalUploads },
                { label: 'Historical Rows', value: workspaceData.databaseSummary.historicalTransactions },
                { label: 'AI Business Insights', value: workspaceData.databaseSummary.aiBusinessInsights },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="p-3.5 rounded-lg bg-[#F4F8FC] dark:bg-[#071120] border border-slate-200 dark:border-slate-800"
                >
                  <div className="text-slate-500">{stat.label}</div>
                  <div className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
                    {stat.value}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* SECTION 2: INDIVIDUAL USER ACTIVITIES */}
      {activeSection === 'activities' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2">
                <span className="font-semibold">User:</span>
                <select
                  value={selectedUserId ?? ''}
                  onChange={(e) => setSelectedUserId(Number(e.target.value))}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {(data?.users || []).map((u) => (
                    <option key={u.id} value={u.id}>
                      #{u.id} {u.fullName} ({u.role})
                    </option>
                  ))}
                </select>
              </label>

              <select
                value={actFilterType}
                onChange={(e) => setActFilterType(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="all">All Activities</option>
                <option value="sale_created">Sales</option>
                <option value="product_created">Products</option>
                <option value="stock_adjusted">Stock</option>
                <option value="expense_logged">Expenses</option>
                <option value="credit_repayment">Udhaar</option>
                <option value="analysis">AI Analysis</option>
                <option value="camera">Camera Scans</option>
                <option value="voice_settings">Voice Settings</option>
              </select>

              <input
                type="date"
                value={actFrom}
                onChange={(e) => setActFrom(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <input
                type="date"
                value={actTo}
                onChange={(e) => setActTo(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <button
              type="button"
              onClick={loadSelectedUserActivities}
              className="px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white dark:bg-sky-500 dark:text-slate-950 font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </button>
          </div>

          {loadingActivities ? (
            <div className="h-48 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse" />
          ) : userActivityData ? (
            <>
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="text-xs text-slate-500">
                    User #{userActivityData.user.id} · {userActivityData.user.role} · Joined{' '}
                    {formatDateShort(userActivityData.user.createdAt)}
                  </div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
                    {userActivityData.user.fullName} ({userActivityData.user.email})
                  </h3>
                  <div className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                    Shop: {userActivityData.shop?.name || 'No shop assigned'} · Last Login:{' '}
                    {userActivityData.user.lastLoginAt
                      ? formatDateTime(userActivityData.user.lastLoginAt)
                      : 'Never'}
                  </div>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-3 text-center text-xs tabular-nums">
                  {[
                    { k: 'Sales', v: userActivityData.counts.sales },
                    { k: 'Products', v: userActivityData.counts.products },
                    { k: 'Customers', v: userActivityData.counts.customers },
                    { k: 'Expenses', v: userActivityData.counts.expenses },
                    { k: 'Voice AI', v: userActivityData.counts.voiceCommands },
                    { k: 'Errors', v: userActivityData.counts.errorsLogged },
                  ].map((c) => (
                    <div
                      key={c.k}
                      className="px-3 py-2 rounded-lg bg-[#F4F8FC] dark:bg-[#071120] border border-slate-200 dark:border-slate-800"
                    >
                      <div className="font-bold text-slate-900 dark:text-white">{c.v}</div>
                      <div className="text-[11px] text-slate-500">{c.k}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
                    Filtered User Activities ({userActivityData.activities.length})
                  </h4>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs max-h-80 overflow-y-auto">
                    {userActivityData.activities.length === 0 ? (
                      <p className="py-6 text-center text-slate-500">No activities match filters.</p>
                    ) : (
                      userActivityData.activities.map((a) => (
                        <div key={a.id} className="py-2.5 flex justify-between gap-3">
                          <div>
                            <div className="font-medium text-slate-900 dark:text-white">
                              {a.summary}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500">
                              {a.activityType}
                            </div>
                          </div>
                          <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                            {formatDateTime(a.createdAt)}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="space-y-6">
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
                      Login History ({userActivityData.loginHistory.length})
                    </h4>
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs max-h-40 overflow-y-auto">
                      {userActivityData.loginHistory.map((l) => (
                        <div key={l.id} className="py-2 flex justify-between">
                          <span>
                            {l.provider} · {l.status}
                          </span>
                          <span className="text-slate-400 tabular-nums">
                            {formatDateTime(l.createdAt)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
                      User Error Logs ({userActivityData.errorLogs.length})
                    </h4>
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs max-h-40 overflow-y-auto">
                      {userActivityData.errorLogs.length === 0 ? (
                        <p className="py-3 text-slate-500">No assistant errors recorded.</p>
                      ) : (
                        userActivityData.errorLogs.map((er) => (
                          <div key={er.id} className="py-2">
                            <div className="font-semibold text-rose-600 dark:text-rose-400">
                              {er.errorCategory} ({er.language})
                            </div>
                            <div className="text-slate-600 dark:text-slate-300">
                              {er.simpleExplanation}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </>
          ) : null}

          {workspaceData?.loginActivity && workspaceData.loginActivity.length > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
                Recent Platform Login Activity ({workspaceData.loginActivity.length})
              </h4>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Timestamp</th>
                      <th className="px-3 py-2 font-semibold">Identifier</th>
                      <th className="px-3 py-2 font-semibold">Method</th>
                      <th className="px-3 py-2 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {workspaceData.loginActivity.slice(0, 20).map((lg) => (
                      <tr key={lg.id}>
                        <td className="px-3 py-2 tabular-nums whitespace-nowrap">
                          {formatDateTime(lg.createdAt)}
                        </td>
                        <td className="px-3 py-2">{formatAccountEmail(lg.email)}</td>
                        <td className="px-3 py-2">{lg.provider}</td>
                        <td className="px-3 py-2 font-semibold">{lg.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {isSettingsView && (
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'platform' as FounderSection, label: 'Platform Settings' },
            { id: 'profile' as FounderSection, label: 'Founder Profile' },
            { id: 'voice' as FounderSection, label: 'Founder Voice AI' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => selectSection(tab.id)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                activeSection === tab.id
                  ? 'bg-[#0B1F3A] text-white dark:bg-sky-500 dark:text-slate-950'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}

      {/* SECTION 3: FOUNDER PROFILE MANAGEMENT */}
      {activeSection === 'profile' && (
        <section className="max-w-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Founder Profile & Public Branding
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Updates here appear on the KSAI Home Page Founder showcase (credentials are never
              exposed).
            </p>
          </div>

          {fpMsg && (
            <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300">
              {fpMsg}
            </div>
          )}

          <form onSubmit={handleSaveFounderProfile} className="space-y-4">
            <div className="flex flex-wrap items-center gap-4">
              <img
                src={fpPhoto || '/src/assets/images/founder_sai_krish_1795530868622.jpg'}
                alt="Founder preview"
                className="w-20 h-20 rounded-xl object-cover border border-slate-300 dark:border-slate-700"
              />
              <div className="space-y-1.5">
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handlePhotoUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload Founder Photo (max 1.4 MB)
                </button>
                {fpPhoto && (
                  <button
                    type="button"
                    onClick={() => setFpPhoto('')}
                    className="ml-2 text-xs text-rose-600 hover:underline cursor-pointer"
                  >
                    Reset to default
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium mb-1">Display Name</label>
                <input
                  type="text"
                  required
                  value={fpName}
                  onChange={(e) => setFpName(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Title</label>
                <input
                  type="text"
                  value={fpTitle}
                  onChange={(e) => setFpTitle(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium mb-1">Public Contact Email</label>
                <input
                  type="email"
                  value={fpEmail}
                  onChange={(e) => setFpEmail(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Contact Phone</label>
                <input
                  type="tel"
                  value={fpPhone}
                  onChange={(e) => setFpPhone(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Founder Biography / Vision</label>
              <textarea
                rows={4}
                value={fpBio}
                onChange={(e) => setFpBio(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Short Description</label>
              <input
                type="text"
                value={fpDesc}
                onChange={(e) => setFpDesc(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={fpSaving}
                className="px-4 py-2 rounded-lg bg-[#0B1F3A] hover:bg-[#132E53] dark:bg-sky-500 dark:text-slate-950 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                {fpSaving ? 'Saving...' : 'Save Founder Profile'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* SECTION 4: FOUNDER AI VOICE CONTROL CENTER */}
      {activeSection === 'voice' && platformVoice && personalVoice && (
        <section className="max-w-4xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Founder AI Voice Control Center
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Manage Platform-Wide Defaults separately from your Personal Founder Voice settings.
              </p>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setVoiceTab('platform')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  voiceTab === 'platform'
                    ? 'bg-[#0B1F3A] text-white dark:bg-sky-500 dark:text-slate-950'
                    : 'border border-slate-300 dark:border-slate-700'
                }`}
              >
                Platform-Wide Defaults
              </button>
              <button
                type="button"
                onClick={() => setVoiceTab('personal')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  voiceTab === 'personal'
                    ? 'bg-[#0B1F3A] text-white dark:bg-sky-500 dark:text-slate-950'
                    : 'border border-slate-300 dark:border-slate-700'
                }`}
              >
                Founder Personal Voice
              </button>
            </div>
          </div>

          {voiceMsg && (
            <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300">
              {voiceMsg}
            </div>
          )}

          {voiceTab === 'platform' ? (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block font-medium mb-1">Default Language</label>
                  <select
                    value={platformVoice.defaultLanguage}
                    onChange={(e) =>
                      setPlatformVoice({ ...platformVoice, defaultLanguage: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    {LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.label} ({l.native})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Default Voice Gender</label>
                  <select
                    value={platformVoice.defaultVoiceGender}
                    onChange={(e) =>
                      setPlatformVoice({ ...platformVoice, defaultVoiceGender: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="female">Female Voice</option>
                    <option value="male">Male Voice</option>
                    <option value="auto">Automatic</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Default System Voice</label>
                  <select
                    value={platformVoice.defaultVoiceUri}
                    onChange={(e) =>
                      setPlatformVoice({ ...platformVoice, defaultVoiceUri: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="default">System Recommended</option>
                    {availableVoices.map((v) => (
                      <option key={v.voiceURI} value={v.voiceURI}>
                        {v.name} ({v.lang})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block font-medium mb-1">
                    Speed ({Number(platformVoice.defaultSpeechRate).toFixed(2)}x)
                  </label>
                  <input
                    type="range"
                    min="0.6"
                    max="1.5"
                    step="0.05"
                    value={platformVoice.defaultSpeechRate}
                    onChange={(e) =>
                      setPlatformVoice({
                        ...platformVoice,
                        defaultSpeechRate: Number(e.target.value),
                      })
                    }
                    className="w-full"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">
                    Pitch ({Number(platformVoice.defaultSpeechPitch).toFixed(2)})
                  </label>
                  <input
                    type="range"
                    min="0.7"
                    max="1.4"
                    step="0.05"
                    value={platformVoice.defaultSpeechPitch}
                    onChange={(e) =>
                      setPlatformVoice({
                        ...platformVoice,
                        defaultSpeechPitch: Number(e.target.value),
                      })
                    }
                    className="w-full"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">
                    Volume ({Math.round(Number(platformVoice.defaultVolume) * 100)}%)
                  </label>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={platformVoice.defaultVolume}
                    onChange={(e) =>
                      setPlatformVoice({
                        ...platformVoice,
                        defaultVolume: Number(e.target.value),
                      })
                    }
                    className="w-full"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium mb-1">Platform Sweet Welcome Message</label>
                <textarea
                  rows={3}
                  value={platformVoice.welcomeMessage}
                  onChange={(e) =>
                    setPlatformVoice({ ...platformVoice, welcomeMessage: e.target.value })
                  }
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>

              <div className="flex flex-wrap gap-5">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={platformVoice.welcomeVoiceEnabled}
                    onChange={(e) =>
                      setPlatformVoice({ ...platformVoice, welcomeVoiceEnabled: e.target.checked })
                    }
                  />
                  Enable Welcome Voice by default
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={platformVoice.errorExplanationVoiceEnabled}
                    onChange={(e) =>
                      setPlatformVoice({
                        ...platformVoice,
                        errorExplanationVoiceEnabled: e.target.checked,
                      })
                    }
                  />
                  Enable Error Explanation Voice
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={platformVoice.assistantResponseVoiceEnabled}
                    onChange={(e) =>
                      setPlatformVoice({
                        ...platformVoice,
                        assistantResponseVoiceEnabled: e.target.checked,
                      })
                    }
                  />
                  Enable Assistant Response Voice
                </label>
              </div>

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() =>
                    previewVoice({
                      language: platformVoice.defaultLanguage,
                      gender: platformVoice.defaultVoiceGender,
                      voiceUri: platformVoice.defaultVoiceUri,
                      rate: Number(platformVoice.defaultSpeechRate),
                      pitch: Number(platformVoice.defaultSpeechPitch),
                      volume: Number(platformVoice.defaultVolume),
                      text: platformVoice.welcomeMessage,
                    })
                  }
                  className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Volume2 className="w-3.5 h-3.5 text-[#7C3AED]" /> Preview Platform Voice
                </button>
                <button
                  type="button"
                  disabled={voiceSaving}
                  onClick={() => handleSaveVoiceScope('platform')}
                  className="px-4 py-2 rounded-lg bg-[#0B1F3A] text-white dark:bg-sky-500 dark:text-slate-950 font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" /> Save Platform Defaults
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block font-medium mb-1">Founder Language</label>
                  <select
                    value={personalVoice.preferredLanguage}
                    onChange={(e) =>
                      setPersonalVoice({ ...personalVoice, preferredLanguage: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    {LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.label} ({l.native})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Personal Voice Gender</label>
                  <select
                    value={personalVoice.voiceGender}
                    onChange={(e) =>
                      setPersonalVoice({ ...personalVoice, voiceGender: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="female">Female Voice</option>
                    <option value="male">Male Voice</option>
                    <option value="auto">Automatic</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">
                    Speed ({Number(personalVoice.speechRate).toFixed(2)}x)
                  </label>
                  <input
                    type="range"
                    min="0.6"
                    max="1.5"
                    step="0.05"
                    value={personalVoice.speechRate}
                    onChange={(e) =>
                      setPersonalVoice({ ...personalVoice, speechRate: Number(e.target.value) })
                    }
                    className="w-full"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() =>
                    previewVoice({
                      language: personalVoice.preferredLanguage,
                      gender: personalVoice.voiceGender,
                      rate: Number(personalVoice.speechRate),
                    })
                  }
                  className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Volume2 className="w-3.5 h-3.5" /> Preview
                </button>
                <button
                  type="button"
                  disabled={voiceSaving}
                  onClick={() => handleSaveVoiceScope('personal')}
                  className="px-4 py-2 rounded-lg bg-[#7C3AED] text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" /> Save Personal Voice
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* SECTION 5: PLATFORM SETTINGS & ERROR LOGS */}
      {activeSection === 'platform' && platGeneral && (
        <div className="space-y-6 max-w-4xl">
          <form
            onSubmit={handleSavePlatformSettings}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 text-xs"
          >
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Global Platform Settings
            </h3>
            {platMsg && (
              <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300">
                {platMsg}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-medium mb-1">Platform Name</label>
                <input
                  type="text"
                  value={platGeneral.platformName}
                  onChange={(e) => setPlatGeneral({ ...platGeneral, platformName: e.target.value })}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Public Tagline</label>
                <input
                  type="text"
                  value={platGeneral.tagline}
                  onChange={(e) => setPlatGeneral({ ...platGeneral, tagline: e.target.value })}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
            </div>
            <div className="flex flex-wrap gap-5 pt-1">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={platGeneral.enableWelcomeVoiceGlobal}
                  onChange={(e) =>
                    setPlatGeneral({ ...platGeneral, enableWelcomeVoiceGlobal: e.target.checked })
                  }
                />
                Global Welcome Voice Enabled
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={platGeneral.enableErrorAssistantGlobal}
                  onChange={(e) =>
                    setPlatGeneral({ ...platGeneral, enableErrorAssistantGlobal: e.target.checked })
                  }
                />
                Global Intelligent Error Assistant Enabled
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={platGeneral.enableCameraScannerGlobal}
                  onChange={(e) =>
                    setPlatGeneral({ ...platGeneral, enableCameraScannerGlobal: e.target.checked })
                  }
                />
                Global Camera Product Scanner Enabled
              </label>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={platSaving}
                className="px-4 py-2 rounded-lg bg-[#0B1F3A] text-white dark:bg-sky-500 dark:text-slate-950 font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                {platSaving ? 'Saving...' : 'Save Platform Settings'}
              </button>
            </div>
          </form>

          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-3">
              Recent AI Error Assistant Logs ({platErrorLogs.length})
            </h3>
            {platErrorLogs.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">No assistant error logs recorded yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs max-h-72 overflow-y-auto">
                {platErrorLogs.map((er) => (
                  <div key={er.id} className="py-2.5 flex justify-between gap-4">
                    <div>
                      <div className="font-semibold text-rose-600 dark:text-rose-400">
                        {er.errorCategory} · {er.language}
                      </div>
                      <div className="text-slate-700 dark:text-slate-200">
                        {er.simpleExplanation}
                      </div>
                    </div>
                    <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                      {formatDateTime(er.createdAt)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
