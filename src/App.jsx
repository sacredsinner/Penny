import React, { useState, useEffect } from 'react';
import { useAuth } from './context/AuthContext';
import { api } from './services/api';
import { Navbar } from './components/Navbar';
import { BottomNav } from './components/BottomNav';
import { DemoBanner } from './components/DemoBanner';
import { SmsSyncModal } from './components/SmsSyncModal';
import { smsService, filterToSources } from './services/smsService';
import { TransactionModal } from './components/TransactionModal';
import { Dashboard } from './pages/Dashboard';
import { TransactionsPage } from './pages/TransactionsPage';
import { ReviewPage } from './pages/ReviewPage';
import { ReportsPage } from './pages/ReportsPage';
import { GoalsPage } from './pages/GoalsPage';
import { SettingsPage } from './pages/SettingsPage';
import { AuthPage } from './pages/AuthPage';
import { MorePage } from './pages/MorePage';
import { useTheme } from './utils/theme';
import { Plus, LayoutDashboard, Receipt, AlertCircle, PieChart, Target, Settings } from 'lucide-react';

export function App() {
  const { user, loading: authLoading, activeCurrency, refreshUser } = useAuth();
  useTheme(); // keeps light/dark in step with the setting and the phone

  const [activeTab, setActiveTab] = useState('dashboard');
  const [transactions, setTransactions] = useState([]);
  const [reports, setReports] = useState(null);
  const [goal, setGoal] = useState(null);
  const [dataLoading, setDataLoading] = useState(false);

  // Modals state
  const [isSmsModalOpen, setIsSmsModalOpen] = useState(false);
  const [isAddTxModalOpen, setIsAddTxModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState(null);
  const [hideDemoBanner, setHideDemoBanner] = useState(false);

  // Auto-import new bank / wallet SMS while the Android app is open
  useEffect(() => {
    const cfg = user?.smsConfig;
    if (!user || !cfg?.autoImport || !smsService.isAvailable()) return undefined;
    const stop = smsService.listenForIncoming(async (msg) => {
      const relevant = filterToSources([msg], cfg);
      if (relevant.length === 0) return;
      try {
        const res = await api.sms.sync(relevant);
        if (res.imported > 0) refreshAllData();
      } catch (err) {
        console.warn('Auto-import failed:', err.message);
      }
    });
    return stop;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, user?.smsConfig?.autoImport, JSON.stringify(user?.smsConfig?.enabledSources), JSON.stringify(user?.smsConfig?.customSenders)]);

  const refreshAllData = async () => {
    if (!user) return;
    setDataLoading(true);
    try {
      const [txRes, repRes, goalRes] = await Promise.all([
        api.transactions.list({ currency: 'ALL' }),
        api.reports.get(),
        api.goals.get()
      ]);
      setTransactions(txRes.transactions || []);
      setReports(repRes.reports || null);
      setGoal(goalRes.goal || null);
    } catch (err) {
      console.error('Failed to load user financial data:', err);
    } finally {
      setDataLoading(false);
    }
  };

  useEffect(() => {
    if (user) {
      refreshAllData();
    }
  }, [user]);

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#F6F7F9] dark:bg-[#0B0E14] flex items-center justify-center text-slate-500 dark:text-slate-400">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin"></div>
          <span className="text-xs font-semibold">Loading Penny...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthPage />;
  }

  const reviewCount = transactions.filter(t => t.status === 'needs_review').length;
  const hasDemoData = transactions.some(t => t.source === 'demo');

  // Transaction Actions
  const handleSaveTx = async (txData) => {
    if (editingTx) {
      await api.transactions.update(editingTx.id, txData);
    } else {
      await api.transactions.create(txData);
    }
    setEditingTx(null);
    await refreshAllData();
  };

  const handleDeleteTx = async (txId) => {
    await api.transactions.delete(txId);
    await refreshAllData();
  };

  const handleApproveTx = async (txId) => {
    await api.transactions.approve(txId);
    await refreshAllData();
  };

  const handleSaveGoal = async (goalData) => {
    const res = await api.goals.save(goalData);
    setGoal(res.goal);
  };

  const handleClearDemoData = async () => {
    await api.data.delete('demo');
    await refreshAllData();
  };

  const handleLoadDemo = async () => {
    try {
      const res = await api.sms.demo();
      alert(res.message);
      await refreshUser();
      await refreshAllData();
    } catch (err) {
      alert(`Demo import failed: ${err.message}`);
    }
  };

  const desktopTabs = [
    { id: 'dashboard', label: 'Home', icon: LayoutDashboard },
    { id: 'transactions', label: 'Activity', icon: Receipt },
    { id: 'review', label: 'Review', icon: AlertCircle, badge: reviewCount },
    { id: 'reports', label: 'Reports', icon: PieChart },
    { id: 'goals', label: 'Budget & goals', icon: Target },
    { id: 'settings', label: 'Settings', icon: Settings }
  ];

  return (
    <div className="min-h-screen bg-[#F6F7F9] dark:bg-[#0B0E14] text-slate-800 dark:text-slate-100 flex flex-col selection:bg-indigo-500 selection:text-white">
      {/* Top Navbar */}
      <Navbar
        onOpenSmsModal={() => setIsSmsModalOpen(true)}
        hasDemoData={hasDemoData}
      />

      {/* Demo Mode Notice Banner (Prompt requirement: clearly labeled demo data) */}
      {hasDemoData && !hideDemoBanner && (
        <DemoBanner
          onClearDemo={handleClearDemoData}
          onDismiss={() => setHideDemoBanner(true)}
        />
      )}

      {/* Desktop Secondary Navigation Bar */}
      <nav className="hidden sm:block px-4 pt-3">
        <div className="max-w-5xl mx-auto flex items-center gap-1 py-1">
          {desktopTabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all relative ${
                  isActive
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-white dark:hover:bg-slate-800/40'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{tab.label}</span>
                {tab.badge > 0 && (
                  <span className="px-1.5 rounded-full text-xs font-bold bg-amber-400 text-slate-950">
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Main Content Area */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 pt-4 pb-32 sm:pb-16">
        {activeTab === 'dashboard' && (
          <Dashboard
            transactions={transactions}
            reports={reports}
            goal={goal}
            onOpenAddModal={() => {
              setEditingTx(null);
              setIsAddTxModalOpen(true);
            }}
            onOpenSmsModal={() => setIsSmsModalOpen(true)}
            onOpenReviewTab={() => setActiveTab('review')}
            onOpenGoalsTab={() => setActiveTab('goals')}
            onOpenTransactionsTab={() => setActiveTab('transactions')}
            onOpenReportsTab={() => setActiveTab('reports')}
            onEditTx={(tx) => {
              setEditingTx(tx);
              setIsAddTxModalOpen(true);
            }}
            loading={dataLoading}
          />
        )}

        {activeTab === 'transactions' && (
          <TransactionsPage
            transactions={transactions}
            onOpenAddModal={() => {
              setEditingTx(null);
              setIsAddTxModalOpen(true);
            }}
            onEditTx={(tx) => {
              setEditingTx(tx);
              setIsAddTxModalOpen(true);
            }}
            onDeleteTx={handleDeleteTx}
          />
        )}

        {activeTab === 'review' && (
          <ReviewPage
            transactions={transactions}
            onApproveTx={handleApproveTx}
            onEditTx={(tx) => {
              setEditingTx(tx);
              setIsAddTxModalOpen(true);
            }}
            onDeleteTx={handleDeleteTx}
          />
        )}

        {activeTab === 'reports' && (
          <ReportsPage
            reports={reports}
            transactions={transactions}
          />
        )}

        {activeTab === 'goals' && (
          <GoalsPage
            goal={goal}
            transactions={transactions}
            onSaveGoal={handleSaveGoal}
          />
        )}

        {activeTab === 'more' && (
          <MorePage
            reviewCount={reviewCount}
            onOpen={setActiveTab}
            onOpenSmsModal={() => setIsSmsModalOpen(true)}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsPage
            onOpenSmsModal={() => setIsSmsModalOpen(true)}
            onResetData={refreshAllData}
            onTriggerDemoSync={handleLoadDemo}
          />
        )}
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <BottomNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onAdd={() => {
          setEditingTx(null);
          setIsAddTxModalOpen(true);
        }}
        reviewCount={reviewCount}
      />

      {/* Modals */}
      <SmsSyncModal
        isOpen={isSmsModalOpen}
        onClose={() => setIsSmsModalOpen(false)}
        onSyncComplete={refreshAllData}
        onOpenSettings={() => { setIsSmsModalOpen(false); setActiveTab('settings'); }}
      />

      <TransactionModal
        isOpen={isAddTxModalOpen}
        onClose={() => {
          setIsAddTxModalOpen(false);
          setEditingTx(null);
        }}
        onSave={handleSaveTx}
        onDelete={handleDeleteTx}
        editingTx={editingTx}
        defaultCurrency={activeCurrency}
      />
    </div>
  );
}
export default App;
