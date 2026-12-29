import { useEffect, useState } from 'react';
import { Layout, NavTab } from './components/Layout';
import { UpdateBillModal } from './components/UpdateBillModal';
import { env } from './config/env';
import { AuthPage } from './pages/AuthPage';
import { BillsPage } from './pages/BillsPage';
import { DashboardPage } from './pages/DashboardPage';
import { GuidePage } from './pages/GuidePage';
import { NewBillPage } from './pages/NewBillPage';
import { ToolsPage } from './pages/ToolsPage';
import { api, authStorage } from './services/api';
import { AuthUser, Bill, PublicConfig } from './types';

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [selectedBill, setSelectedBill] = useState<Bill | null>(null);
  const [lastUpdatedBill, setLastUpdatedBill] = useState<Bill | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);
  const [config, setConfig] = useState<PublicConfig>({
    shopName: env.shopName,
    currencySymbol: env.currencySymbol,
    billPrefix: 'BILL',
    rental: env.rentalRules,
  });

  useEffect(() => {
    authStorage.setUnauthorizedHandler(() => {
      setUser(null);
      setSelectedBill(null);
    });

    api
      .getConfig()
      .then((serverCfg) => {
        setConfig(serverCfg);
      })
      .catch(() => {
        // Fallback to .env values if backend is unreachable on initial mount
      });

    const token = authStorage.getToken();
    if (!token) {
      setAuthChecking(false);
      return;
    }

    api
      .getMe()
      .then((me) => {
        setUser(me);
      })
      .catch(() => {
        authStorage.clearToken();
        setUser(null);
      })
      .finally(() => {
        setAuthChecking(false);
      });

    return () => {
      authStorage.setUnauthorizedHandler(null);
    };
  }, []);

  const handleLogout = () => {
    authStorage.clearToken();
    setUser(null);
    setSelectedBill(null);
    setActiveTab('dashboard');
  };

  const handleOpenUpdateBill = async (bill: Bill) => {
    try {
      const fresh = await api.getBill(bill._id);
      setSelectedBill(fresh);
    } catch {
      setSelectedBill(bill);
    }
  };

  if (authChecking) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center text-slate-300 text-sm">
        Checking session...
      </div>
    );
  }

  if (!user) {
    return (
      <AuthPage
        config={config}
        onAuthenticated={(authenticatedUser) => {
          setUser(authenticatedUser);
          setActiveTab('dashboard');
          setRefreshToken((n) => n + 1);
        }}
      />
    );
  }

  return (
    <Layout
      activeTab={activeTab}
      onTabChange={setActiveTab}
      config={config}
      user={user}
      onLogout={handleLogout}
    >
      {activeTab === 'dashboard' && (
        <DashboardPage
          config={config}
          onNavigate={setActiveTab}
          onSelectBillForUpdate={handleOpenUpdateBill}
          refreshToken={refreshToken}
          lastUpdatedBill={lastUpdatedBill}
        />
      )}

      {activeTab === 'new-bill' && (
        <NewBillPage
          config={config}
          onBillCreated={() => {
            setRefreshToken((n) => n + 1);
            setActiveTab('bills');
          }}
        />
      )}

      {activeTab === 'bills' && (
        <BillsPage
          config={config}
          onSelectBillForUpdate={handleOpenUpdateBill}
          refreshToken={refreshToken}
          lastUpdatedBill={lastUpdatedBill}
        />
      )}

      {activeTab === 'tools' && <ToolsPage config={config} />}

      {activeTab === 'guide' && <GuidePage config={config} />}

      {selectedBill && (
        <UpdateBillModal
          bill={selectedBill}
          config={config}
          onClose={() => setSelectedBill(null)}
          onUpdated={(updatedBill) => {
            setLastUpdatedBill(updatedBill);
            setSelectedBill(null);
            setRefreshToken((n) => n + 1);
          }}
          onBillChanged={(updatedBill) => {
            setLastUpdatedBill(updatedBill);
            setSelectedBill(updatedBill);
            setRefreshToken((n) => n + 1);
          }}
        />
      )}
    </Layout>
  );
}
