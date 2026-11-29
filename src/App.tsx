import React, { useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { VoiceProvider } from './context/VoiceContext';
import { AppShell } from './components/AppShell';
import { LandingPage } from './pages/LandingPage';
import { AuthPages, GoogleShopOnboardingModal } from './pages/AuthPages';
import { DashboardPage } from './pages/DashboardPage';
import { VoiceAssistantPage } from './pages/VoiceAssistantPage';
import { InventoryPage } from './pages/InventoryPage';
import { SuppliersPage } from './pages/SuppliersPage';
import { CameraScannerPage } from './pages/CameraScannerPage';
import { SalesPage } from './pages/SalesPage';
import { CustomersPage } from './pages/CustomersPage';
import { ExpensesPage } from './pages/ExpensesPage';
import { CashiersPage } from './pages/CashiersPage';
import { ReportsPage } from './pages/ReportsPage';
import { HistoricalDataPage } from './pages/HistoricalDataPage';
import { ShopAnalysisPage } from './pages/ShopAnalysisPage';
import { PeriodAnalysisPage } from './pages/PeriodAnalysisPage';
import { RecommendationsPage } from './pages/RecommendationsPage';
import { AiHistoryPage } from './pages/AiHistoryPage';
import { ShopProfilePage } from './pages/ShopProfilePage';
import { SettingsPage } from './pages/SettingsPage';
import { FounderAdminPage } from './pages/FounderAdminPage';
import type { AppPage } from './types';

function isFounderPage(page: AppPage): boolean {
  return page === 'founder' || page.startsWith('founder_');
}

function KsaiRouter() {
  const { loading, user, shop, permissions } = useAuth();
  const [guestPage, setGuestPage] = useState<'landing' | 'login' | 'register'>('landing');
  const [activePage, setActivePage] = useState<AppPage>('dashboard');

  useEffect(() => {
    if (!user) return;
    if (user.role === 'founder_admin' && !shop) {
      setActivePage('founder');
    } else if (user.role === 'founder_admin' && (activePage === 'landing' || activePage === 'login' || activePage === 'register')) {
      setActivePage('founder');
    } else if (activePage === 'landing' || activePage === 'login' || activePage === 'register') {
      setActivePage('dashboard');
    }
  }, [user, shop]);

  const canAccessPage = (page: AppPage): boolean => {
    if (!user) return false;
    if (isFounderPage(page)) {
      return user.role === 'founder_admin';
    }
    if (!shop) return page === 'settings';
    if (user.role !== 'cashier_assistant') return true;
    switch (page) {
      case 'sales':
        return Boolean(permissions?.canCreateSales);
      case 'inventory':
      case 'suppliers':
      case 'scanner':
        return Boolean(permissions?.canManageInventory);
      case 'customers':
        return Boolean(permissions?.canManageCustomers);
      case 'expenses':
        return Boolean(permissions?.canManageExpenses);
      case 'reports':
      case 'historical':
      case 'analysis':
      case 'weekly':
      case 'monthly':
      case 'recommendations':
        return Boolean(permissions?.canViewReports);
      case 'cashiers':
      case 'shop_profile':
        return false;
      default:
        return true;
    }
  };

  const handleNavigate = (page: AppPage) => {
    if (canAccessPage(page)) {
      setActivePage(page);
    } else {
      setActivePage(user?.role === 'founder_admin' && !shop ? 'founder' : 'dashboard');
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F4F8FC] dark:bg-[#071120] flex items-center justify-center">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 rounded-full border-2 border-[#0B1F3A] border-t-transparent dark:border-sky-400 dark:border-t-transparent animate-spin mx-auto" />
          <div className="text-xs font-medium text-slate-600 dark:text-slate-400">
            Loading KSAI Voice Kirana...
          </div>
        </div>
      </div>
    );
  }

  if (!user) {
    if (guestPage === 'landing') {
      return (
        <LandingPage
          onNavigateLogin={() => setGuestPage('login')}
          onNavigateRegister={() => setGuestPage('register')}
        />
      );
    }
    return (
      <AuthPages
        mode={guestPage}
        onSwitchMode={(m) => setGuestPage(m)}
        onBackLanding={() => setGuestPage('landing')}
      />
    );
  }

  if (!shop && user.role !== 'founder_admin') {
    return <GoogleShopOnboardingModal />;
  }

  const resolvedPage: AppPage = canAccessPage(activePage)
    ? activePage
    : user.role === 'founder_admin'
    ? 'founder'
    : 'dashboard';

  return (
    <AppShell
      currentPage={resolvedPage}
      onNavigate={handleNavigate}
      onLoggedOut={() => setGuestPage('login')}
    >
      {resolvedPage === 'dashboard' && <DashboardPage onNavigate={handleNavigate} />}
      {resolvedPage === 'voice' && <VoiceAssistantPage />}
      {resolvedPage === 'inventory' && <InventoryPage />}
      {resolvedPage === 'suppliers' && <SuppliersPage />}
      {resolvedPage === 'scanner' && <CameraScannerPage />}
      {resolvedPage === 'sales' && <SalesPage />}
      {resolvedPage === 'customers' && <CustomersPage />}
      {resolvedPage === 'expenses' && <ExpensesPage />}
      {resolvedPage === 'cashiers' && <CashiersPage />}
      {resolvedPage === 'reports' && <ReportsPage />}
      {resolvedPage === 'historical' && <HistoricalDataPage />}
      {resolvedPage === 'analysis' && <ShopAnalysisPage />}
      {resolvedPage === 'weekly' && <PeriodAnalysisPage mode="weekly" />}
      {resolvedPage === 'monthly' && <PeriodAnalysisPage mode="monthly" />}
      {resolvedPage === 'recommendations' && <RecommendationsPage />}
      {resolvedPage === 'ai_history' && <AiHistoryPage />}
      {resolvedPage === 'shop_profile' && <ShopProfilePage />}
      {resolvedPage === 'settings' && <SettingsPage />}
      {resolvedPage === 'founder' && (
        <FounderAdminPage section="dashboard" onNavigatePage={handleNavigate} onLoggedOut={() => setGuestPage('login')} />
      )}
      {resolvedPage === 'founder_shopkeepers' && (
        <FounderAdminPage section="shopkeepers" onNavigatePage={handleNavigate} onLoggedOut={() => setGuestPage('login')} />
      )}
      {resolvedPage === 'founder_analytics' && (
        <FounderAdminPage section="analytics" onNavigatePage={handleNavigate} onLoggedOut={() => setGuestPage('login')} />
      )}
      {resolvedPage === 'founder_shops' && (
        <FounderAdminPage section="shops" onNavigatePage={handleNavigate} onLoggedOut={() => setGuestPage('login')} />
      )}
      {resolvedPage === 'founder_reports' && (
        <FounderAdminPage section="reports" onNavigatePage={handleNavigate} onLoggedOut={() => setGuestPage('login')} />
      )}
      {resolvedPage === 'founder_historical' && (
        <FounderAdminPage section="historical" onNavigatePage={handleNavigate} onLoggedOut={() => setGuestPage('login')} />
      )}
      {resolvedPage === 'founder_ai' && (
        <FounderAdminPage section="ai" onNavigatePage={handleNavigate} onLoggedOut={() => setGuestPage('login')} />
      )}
      {resolvedPage === 'founder_users' && (
        <FounderAdminPage section="users" onNavigatePage={handleNavigate} onLoggedOut={() => setGuestPage('login')} />
      )}
      {resolvedPage === 'founder_database' && (
        <FounderAdminPage section="database" onNavigatePage={handleNavigate} onLoggedOut={() => setGuestPage('login')} />
      )}
      {resolvedPage === 'founder_activities' && (
        <FounderAdminPage section="activities" onNavigatePage={handleNavigate} onLoggedOut={() => setGuestPage('login')} />
      )}
      {resolvedPage === 'founder_profile' && (
        <FounderAdminPage section="profile" onNavigatePage={handleNavigate} onLoggedOut={() => setGuestPage('login')} />
      )}
      {resolvedPage === 'founder_voice' && (
        <FounderAdminPage section="voice" onNavigatePage={handleNavigate} onLoggedOut={() => setGuestPage('login')} />
      )}
      {resolvedPage === 'founder_settings' && (
        <FounderAdminPage section="platform" onNavigatePage={handleNavigate} onLoggedOut={() => setGuestPage('login')} />
      )}
    </AppShell>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <VoiceProvider>
        <KsaiRouter />
      </VoiceProvider>
    </AuthProvider>
  );
}
