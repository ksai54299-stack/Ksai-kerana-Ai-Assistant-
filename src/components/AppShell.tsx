import React from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  Boxes,
  Building2,
  CalendarDays,
  CalendarRange,
  Camera,
  Database,
  FileSpreadsheet,
  History,
  LayoutDashboard,
  Lightbulb,
  LineChart,
  LogOut,
  Mic,
  Moon,
  ReceiptIndianRupee,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Sliders,
  Sun,
  Truck,
  UserCheck,
  UserCog,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useVoice } from '../context/VoiceContext';
import { LANGUAGES } from '../lib/format';
import type { AppPage } from '../types';

interface AppShellProps {
  currentPage: AppPage;
  onNavigate: (page: AppPage) => void;
  onLoggedOut?: () => void;
  children: React.ReactNode;
}

interface NavItem {
  id: AppPage;
  label: string;
  icon: React.FC<{ className?: string }>;
  visible: boolean;
}

export const AppShell: React.FC<AppShellProps> = ({
  currentPage,
  onNavigate,
  onLoggedOut,
  children,
}) => {
  const { user, shop, permissions, unreadNotifications, theme, toggleTheme, logout } = useAuth();
  const { settings: voiceSettings, toggleMute, isSpeaking, replayWelcomeNow } = useVoice();

  const shortLang = (voiceSettings.language || user?.preferredLanguage || 'en').split('-')[0];
  const langLabel = LANGUAGES.find((l) => l.code === shortLang)?.label || 'English';

  const hasShop = Boolean(shop);
  const isCashier = user?.role === 'cashier_assistant';
  const isFounder = user?.role === 'founder_admin';

  const operationsNav: NavItem[] = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, visible: hasShop },
    { id: 'voice', label: 'Voice AI', icon: Mic, visible: hasShop },
    {
      id: 'sales',
      label: 'Sales & Billing',
      icon: ShoppingBag,
      visible: hasShop && (!isCashier || Boolean(permissions?.canCreateSales)),
    },
    {
      id: 'inventory',
      label: 'Inventory',
      icon: Boxes,
      visible: hasShop && (!isCashier || Boolean(permissions?.canManageInventory)),
    },
    {
      id: 'scanner',
      label: 'Camera Scanner',
      icon: Camera,
      visible: hasShop && (!isCashier || Boolean(permissions?.canManageInventory)),
    },
    {
      id: 'suppliers',
      label: 'Suppliers',
      icon: Truck,
      visible: hasShop && (!isCashier || Boolean(permissions?.canManageInventory)),
    },
    {
      id: 'customers',
      label: 'Customers & Udhaar',
      icon: Users,
      visible: hasShop && (!isCashier || Boolean(permissions?.canManageCustomers)),
    },
    {
      id: 'expenses',
      label: 'Expenses',
      icon: ReceiptIndianRupee,
      visible: hasShop && (!isCashier || Boolean(permissions?.canManageExpenses)),
    },
    {
      id: 'cashiers',
      label: 'Cashiers',
      icon: UserCog,
      visible: hasShop && !isCashier,
    },
  ];

  const intelligenceNav: NavItem[] = [
    {
      id: 'analysis',
      label: 'Shop Analysis',
      icon: LineChart,
      visible: hasShop && (!isCashier || Boolean(permissions?.canViewReports)),
    },
    {
      id: 'weekly',
      label: 'Weekly Analysis',
      icon: CalendarDays,
      visible: hasShop && (!isCashier || Boolean(permissions?.canViewReports)),
    },
    {
      id: 'monthly',
      label: 'Monthly Analysis',
      icon: CalendarRange,
      visible: hasShop && (!isCashier || Boolean(permissions?.canViewReports)),
    },
    {
      id: 'recommendations',
      label: 'Recommendations',
      icon: Lightbulb,
      visible: hasShop && (!isCashier || Boolean(permissions?.canViewReports)),
    },
    {
      id: 'historical',
      label: 'Historical Data',
      icon: FileSpreadsheet,
      visible: hasShop && (!isCashier || Boolean(permissions?.canViewReports)),
    },
    { id: 'ai_history', label: 'AI History', icon: History, visible: hasShop },
    { id: 'shop_profile', label: 'My Shop Profile', icon: Building2, visible: hasShop && !isCashier },
    {
      id: 'reports',
      label: 'Ledger Reports',
      icon: FileSpreadsheet,
      visible: hasShop && (!isCashier || Boolean(permissions?.canViewReports)),
    },
  ];

  const adminNav: NavItem[] = [
    { id: 'settings', label: 'Voice & Settings', icon: Settings, visible: true },
    { id: 'founder', label: 'Founder Dashboard', icon: ShieldCheck, visible: isFounder },
    { id: 'founder_shopkeepers', label: 'Shopkeepers', icon: Users, visible: isFounder },
    { id: 'founder_analytics', label: 'Shop Analytics', icon: BarChart3, visible: isFounder },
    { id: 'founder_shops', label: 'All Shops', icon: Building2, visible: isFounder },
    { id: 'founder_reports', label: 'Business Reports', icon: FileSpreadsheet, visible: isFounder },
    { id: 'founder_historical', label: 'Historical Data', icon: History, visible: isFounder },
    { id: 'founder_ai', label: 'AI Analysis', icon: Lightbulb, visible: isFounder },
    { id: 'founder_users', label: 'User Management', icon: UserCog, visible: isFounder },
    { id: 'founder_database', label: 'Database Management', icon: Database, visible: isFounder },
    { id: 'founder_activities', label: 'Activity Logs', icon: Activity, visible: isFounder },
    { id: 'founder_profile', label: 'Founder Profile', icon: UserCheck, visible: isFounder },
    { id: 'founder_voice', label: 'Founder Voice AI', icon: Volume2, visible: isFounder },
    { id: 'founder_settings', label: 'Platform Settings', icon: Sliders, visible: isFounder },
  ];

  const allNav = [...operationsNav, ...intelligenceNav, ...adminNav].filter((n) => n.visible);
  const activeTitle =
    allNav.find((n) => n.id === currentPage)?.label || (hasShop ? 'Dashboard' : 'Founder Console');

  const renderGroup = (title: string, items: NavItem[]) => {
    const visibleItems = items.filter((n) => n.visible);
    if (!visibleItems.length) return null;
    return (
      <div className="space-y-1">
        <div className="px-3.5 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          {title}
        </div>
        {visibleItems.map((item) => {
          const Icon = item.icon;
          const active = currentPage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`w-full flex items-center gap-3 px-3.5 py-2 rounded-xl text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? item.id === 'voice'
                    ? 'bg-[#7C3AED] text-white'
                    : 'bg-sky-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#F4F8FC] dark:bg-[#071120] text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-[#0B1F3A] text-slate-100 border-r border-slate-800 z-30">
        <div className="px-6 py-4 border-b border-slate-800/80">
          <div className="text-lg font-bold tracking-tight text-white font-display">
            KSAI Voice Kirana
          </div>
          <div className="text-xs text-sky-300 mt-0.5 truncate">
            {shop?.name || 'Platform Command Center'}
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-3">
          {renderGroup('Operations', operationsNav)}
          {renderGroup('Business Intelligence', intelligenceNav)}
          {renderGroup(isFounder ? 'Admin & Settings' : 'Preferences', adminNav)}
        </nav>

        <div className="p-4 border-t border-slate-800/80 space-y-3">
          <div className="text-xs text-slate-300">
            <div className="font-semibold text-white truncate">{user?.fullName}</div>
            <div className="text-slate-400 truncate mt-0.5">
              {user?.role === 'founder_admin'
                ? 'Founder Admin · KSAI'
                : user?.role === 'cashier_assistant'
                ? 'Cashier Assistant'
                : 'Shop Owner'}{' '}
              · {langLabel}
            </div>
          </div>
          <button
            type="button"
            onClick={() => logout(onLoggedOut)}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium bg-slate-800/90 hover:bg-slate-800 text-slate-200 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content Column */}
      <div className="flex-1 lg:pl-64 flex flex-col min-h-screen pb-20 lg:pb-0">
        {/* Top Context Bar */}
        <header className="sticky top-0 z-20 bg-white/95 dark:bg-[#0B172A]/95 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {shop?.name || 'KSAI Platform'} · {activeTitle}
            </div>
            <h1 className="text-lg font-bold text-slate-900 dark:text-white truncate">
              {activeTitle}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {hasShop && (
              <button
                type="button"
                onClick={() => onNavigate('voice')}
                className="px-3.5 py-2 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Mic className="w-3.5 h-3.5" />
                <span>Voice AI</span>
              </button>
            )}

            <button
              type="button"
              onClick={toggleMute}
              title={voiceSettings.muted ? 'Unmute AI Voice' : 'Mute AI Voice'}
              aria-label={voiceSettings.muted ? 'Unmute AI Voice' : 'Mute AI Voice'}
              className={`p-2 rounded-lg border text-xs flex items-center gap-1 cursor-pointer ${
                voiceSettings.muted
                  ? 'border-slate-200 dark:border-slate-700 text-slate-400'
                  : isSpeaking
                  ? 'border-sky-400 bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {voiceSettings.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>

            {hasShop && (
              <button
                type="button"
                onClick={replayWelcomeNow}
                title="Hear KSAI Welcome Greeting"
                className="hidden sm:inline-flex px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Welcome
              </button>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle light or dark mode"
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {unreadNotifications > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('inventory')}
                aria-label="Low stock alerts"
                className="relative p-2 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                <span className="sr-only">{unreadNotifications} alerts</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => logout(onLoggedOut)}
              aria-label="Sign out"
              className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Page Body */}
        <main key={currentPage} className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto ksai-fade-up">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation (<= 15% viewport height) */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white dark:bg-[#0B172A] border-t border-slate-200 dark:border-slate-800 px-2 py-1.5 flex items-center justify-around">
        {(hasShop
          ? [
              { id: 'dashboard' as AppPage, label: 'Home', icon: LayoutDashboard, show: true },
              {
                id: 'sales' as AppPage,
                label: 'Sales',
                icon: ShoppingBag,
                show: !isCashier || Boolean(permissions?.canCreateSales),
              },
              { id: 'voice' as AppPage, label: 'Voice', icon: Mic, show: true },
              {
                id: 'analysis' as AppPage,
                label: 'Analysis',
                icon: BarChart3,
                show: !isCashier || Boolean(permissions?.canViewReports),
              },
              {
                id: 'scanner' as AppPage,
                label: 'Scan',
                icon: Camera,
                show: !isCashier || Boolean(permissions?.canManageInventory),
              },
              { id: 'settings' as AppPage, label: 'More', icon: Settings, show: true },
            ].filter((i) => i.show)
          : [
              { id: 'founder' as AppPage, label: 'Console', icon: ShieldCheck },
              { id: 'founder_activities' as AppPage, label: 'Users', icon: Activity },
              { id: 'founder_voice' as AppPage, label: 'Voice', icon: Volume2 },
              { id: 'founder_profile' as AppPage, label: 'Profile', icon: UserCheck },
              { id: 'settings' as AppPage, label: 'Settings', icon: Settings },
            ]
        ).map((item) => {
          const Icon = item.icon;
          const active = currentPage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`flex flex-col items-center justify-center min-w-[48px] min-h-[44px] px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer ${
                item.id === 'voice'
                  ? 'bg-[#7C3AED] text-white'
                  : active
                  ? 'text-sky-600 dark:text-sky-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-4 h-4 mb-0.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
