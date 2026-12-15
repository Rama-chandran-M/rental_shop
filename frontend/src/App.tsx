import { useEffect, useState } from 'react';
import { DevDataControls } from './components/DevDataControls';
import { Layout, NavTab } from './components/Layout';
import { UpdateBillModal } from './components/UpdateBillModal';
import { env } from './config/env';
import { BillsPage } from './pages/BillsPage';
import { DashboardPage } from './pages/DashboardPage';
import { GuidePage } from './pages/GuidePage';
import { NewBillPage } from './pages/NewBillPage';
import { ToolsPage } from './pages/ToolsPage';
import { api } from './services/api';
import { Bill, PublicConfig } from './types';

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [selectedBill, setSelectedBill] = useState<Bill | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);
  const [config, setConfig] = useState<PublicConfig>({
    shopName: env.shopName,
    currencySymbol: env.currencySymbol,
    billPrefix: 'BILL',
    rental: env.rentalRules,
  });

  useEffect(() => {
    api
      .getConfig()
      .then((serverCfg) => {
        setConfig(serverCfg);
      })
      .catch(() => {
        // Fallback to .env values if backend is unreachable on initial mount
      });
  }, []);

  const handleOpenUpdateBill = async (bill: Bill) => {
    try {
      const fresh = await api.getBill(bill._id);
      setSelectedBill(fresh);
    } catch {
      setSelectedBill(bill);
    }
  };

  return (
    <Layout
      activeTab={activeTab}
      onTabChange={setActiveTab}
      config={config}
      footerExtra={
        <DevDataControls onChanged={() => setRefreshToken((n) => n + 1)} />
      }
    >
      {activeTab === 'dashboard' && (
        <DashboardPage
          config={config}
          onNavigate={setActiveTab}
          onSelectBillForUpdate={handleOpenUpdateBill}
          refreshToken={refreshToken}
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
        />
      )}

      {activeTab === 'tools' && <ToolsPage config={config} />}

      {activeTab === 'guide' && <GuidePage config={config} />}

      {selectedBill && (
        <UpdateBillModal
          bill={selectedBill}
          config={config}
          onClose={() => setSelectedBill(null)}
          onUpdated={() => {
            setSelectedBill(null);
            setRefreshToken((n) => n + 1);
          }}
        />
      )}
    </Layout>
  );
}
