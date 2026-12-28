import { ReactNode } from 'react';
import {
  BookOpen,
  FilePlus2,
  LayoutDashboard,
  LogOut,
  ReceiptText,
  Wrench,
} from 'lucide-react';
import { AuthUser, PublicConfig } from '../types';

export type NavTab = 'dashboard' | 'new-bill' | 'bills' | 'tools' | 'guide';

interface LayoutProps {
  activeTab: NavTab;
  onTabChange: (tab: NavTab) => void;
  config: PublicConfig;
  user?: AuthUser | null;
  onLogout?: () => void;
  children: ReactNode;
}

const navItems: Array<{
  id: NavTab;
  label: string;
  shortLabel: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Home', icon: LayoutDashboard },
  { id: 'new-bill', label: 'New Rental Bill', shortLabel: 'New Bill', icon: FilePlus2 },
  { id: 'bills', label: 'Bills & Returns', shortLabel: 'Bills', icon: ReceiptText },
  { id: 'tools', label: 'Tools Catalog', shortLabel: 'Tools', icon: Wrench },
  { id: 'guide', label: 'Billing Guide', shortLabel: 'Guide', icon: BookOpen },
];

export function Layout({
  activeTab,
  onTabChange,
  config,
  user,
  onLogout,
  children,
}: LayoutProps) {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <header className="bg-slate-900 text-white shadow-md sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between gap-3 py-3 md:py-3.5">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center shadow shrink-0">
                <Wrench className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-bold tracking-tight leading-tight truncate">
                  {config.shopName}
                </h1>
                <p className="text-[11px] sm:text-xs text-slate-400 truncate">
                  {config.rental.baseDayHours}h + {config.rental.graceHours}h Grace Rule
                </p>
              </div>
            </div>

            {/* Desktop Navigation & User */}
            <div className="flex items-center gap-2">
              <nav className="hidden md:flex flex-wrap items-center gap-1.5">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onTabChange(item.id)}
                      className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                        active
                          ? 'bg-amber-500 text-slate-950 font-semibold shadow-sm'
                          : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>

              {user && onLogout && (
                <div className="flex items-center gap-2 pl-2 md:border-l md:border-slate-700">
                  <div className="hidden sm:block text-right leading-tight">
                    <div className="text-xs font-semibold text-white truncate max-w-[120px]">
                      {user.fullName}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      @{user.username}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onLogout}
                    title="Sign Out"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Sign Out</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 pt-4 pb-20 sm:py-6">
        {children}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 shadow-[0_-4px_16px_rgba(15,23,42,0.08)]"
      >
        <div className="grid grid-cols-5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onTabChange(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 py-2 px-1 text-[11px] font-medium transition-colors cursor-pointer ${
                  active
                    ? 'text-amber-600 font-bold'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <span
                  className={`p-1.5 rounded-xl transition-colors ${
                    active ? 'bg-amber-100 text-amber-700' : ''
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </span>
                <span className="truncate max-w-full">{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
