import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FilePlus2,
  IndianRupee,
  Wrench,
} from 'lucide-react';
import { BillStatusBadge } from '../components/StatusBadge';
import { NavTab } from '../components/Layout';
import { api } from '../services/api';
import { Bill, DashboardStats, PublicConfig } from '../types';
import { formatCurrency, formatDateTime } from '../utils/formatters';

interface DashboardPageProps {
  config: PublicConfig;
  onNavigate: (tab: NavTab) => void;
  onSelectBillForUpdate: (bill: Bill) => void;
  refreshToken: number;
  lastUpdatedBill?: Bill | null;
}

export function DashboardPage({
  config,
  onNavigate,
  onSelectBillForUpdate,
  refreshToken,
  lastUpdatedBill,
}: DashboardPageProps) {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [activeBills, setActiveBills] = useState<Bill[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!lastUpdatedBill) return;
    setActiveBills((prev) => {
      if (lastUpdatedBill.status === 'CLOSED') {
        return prev.filter((b) => b._id !== lastUpdatedBill._id);
      }
      const exists = prev.some((b) => b._id === lastUpdatedBill._id);
      return exists
        ? prev.map((b) => (b._id === lastUpdatedBill._id ? lastUpdatedBill : b))
        : [lastUpdatedBill, ...prev];
    });
  }, [lastUpdatedBill]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError('');
      try {
        const [statsRes, openBills, partialBills] = await Promise.all([
          api.getDashboardStats(),
          api.getBills({ status: 'OPEN' }),
          api.getBills({ status: 'PARTIAL' }),
        ]);
        if (!cancelled) {
          setStats(statsRes);
          setActiveBills([...openBills, ...partialBills]);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : 'Failed to load dashboard',
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [refreshToken]);

  const cur = config.currencySymbol;

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900">
            Shop Overview
          </h2>
          <p className="text-xs sm:text-sm text-slate-500">
            Track active tool rentals, pending returns, and partial balances.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('new-bill')}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-3 sm:py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-sm shadow-sm cursor-pointer"
        >
          <FilePlus2 className="w-4 h-4" /> Create New Rental Bill
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
          {error}
        </div>
      )}

      {/* KPI Cards (2x2 on phones, 4-col on desktop) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white p-3.5 sm:p-5 rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 text-[11px] sm:text-xs font-semibold uppercase">
            <span>Open Bills</span>
            <Clock className="w-4 h-4 text-amber-500 shrink-0" />
          </div>
          <p className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-1.5 sm:mt-2">
            {loading ? '—' : stats?.openCount ?? 0}
          </p>
          <p className="text-[11px] sm:text-xs text-slate-500 mt-1">
            {stats?.activeToolsOutCount ?? 0} tool unit(s) out
          </p>
        </div>

        <div className="bg-white p-3.5 sm:p-5 rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 text-[11px] sm:text-xs font-semibold uppercase">
            <span>Partial Bills</span>
            <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
          </div>
          <p className="text-2xl sm:text-3xl font-extrabold text-rose-600 mt-1.5 sm:mt-2">
            {loading ? '—' : stats?.partialCount ?? 0}
          </p>
          <p className="text-[11px] sm:text-xs text-slate-500 mt-1">
            Unpaid closed returns
          </p>
        </div>

        <div className="bg-white p-3.5 sm:p-5 rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 text-[11px] sm:text-xs font-semibold uppercase">
            <span>Collected</span>
            <IndianRupee className="w-4 h-4 text-emerald-600 shrink-0" />
          </div>
          <p className="text-xl sm:text-3xl font-extrabold text-emerald-700 mt-1.5 sm:mt-2 truncate">
            {loading ? '—' : formatCurrency(stats?.totalRevenueCollected ?? 0, cur)}
          </p>
          <p className="text-[11px] sm:text-xs text-slate-500 mt-1">
            {stats?.totalBills ?? 0} bills ({stats?.closedCount ?? 0} closed)
          </p>
        </div>

        <div className="bg-white p-3.5 sm:p-5 rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 text-[11px] sm:text-xs font-semibold uppercase">
            <span>Outstanding</span>
            <Wrench className="w-4 h-4 text-slate-600 shrink-0" />
          </div>
          <p className="text-xl sm:text-3xl font-extrabold text-slate-900 mt-1.5 sm:mt-2 truncate">
            {loading
              ? '—'
              : formatCurrency(stats?.totalOutstandingBalance ?? 0, cur)}
          </p>
          <p className="text-[11px] sm:text-xs text-slate-500 mt-1">
            {(stats?.openCount ?? 0) + (stats?.partialCount ?? 0)} open &amp; partial
          </p>
        </div>
      </div>

      {/* Active Open & Partial Bills */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200 flex items-center justify-between gap-2">
          <h3 className="font-bold text-sm sm:text-base text-slate-900">
            Active &amp; Pending Bills ({activeBills.length})
          </h3>
          <button
            type="button"
            onClick={() => onNavigate('bills')}
            className="text-xs sm:text-sm font-semibold text-amber-700 hover:underline cursor-pointer shrink-0"
          >
            Search All →
          </button>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Loading active bills...
          </div>
        ) : activeBills.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
            <p className="text-sm font-medium text-slate-700">
              No open or partial bills right now.
            </p>
            <p className="text-xs text-slate-500">
              Create a new rental bill when a customer takes tools.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Card List */}
            <div className="md:hidden divide-y divide-slate-200">
              {activeBills.map((bill) => (
                <div key={bill._id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-slate-500">
                        {bill.billNo}
                      </p>
                      <p className="font-bold text-slate-900 text-base">
                        {bill.customerName}
                      </p>
                      <p className="text-xs text-slate-500">{bill.mobileNumber}</p>
                    </div>
                    <BillStatusBadge
                      status={bill.status}
                      returnStatus={bill.returnStatus}
                    />
                  </div>

                  <div className="text-xs text-slate-700 bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                    <div className="font-medium">
                      {bill.items
                        .map((i) => `${i.toolName} (${i.quantity})`)
                        .join(', ')}
                    </div>
                    <div className="text-slate-500 mt-1 flex items-center justify-between">
                      <span>{formatDateTime(bill.rentedAt)}</span>
                      <span className="font-semibold text-amber-800">
                        {bill.summary.currentBilledDays}d ({bill.summary.humanDuration})
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-1">
                    <div>
                      <span className="text-xs text-slate-500">Est: </span>
                      <span className="text-sm font-bold text-slate-900">
                        {formatCurrency(bill.summary.totalEstimatedBillAmount, cur)}
                      </span>
                      <span className="mx-1.5 text-slate-300">|</span>
                      <span className="text-xs font-bold text-rose-600">
                        Due: {formatCurrency(bill.summary.estimatedTotalDue, cur)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSelectBillForUpdate(bill)}
                      className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer shrink-0"
                    >
                      Update Bill
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3">Bill No</th>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Taken On</th>
                    <th className="px-4 py-3">Duration</th>
                    <th className="px-4 py-3">Tools</th>
                    <th className="px-4 py-3 text-right">Est. Total / Due</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {activeBills.map((bill) => (
                    <tr key={bill._id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-bold text-slate-900">
                        {bill.billNo}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-800">
                          {bill.customerName}
                        </div>
                        <div className="text-xs text-slate-500">
                          {bill.mobileNumber}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {formatDateTime(bill.rentedAt)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-amber-800">
                          {bill.summary.currentBilledDays}d billed
                        </div>
                        <div className="text-xs text-slate-500">
                          {bill.summary.humanDuration}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">
                        {bill.items
                          .map((i) => `${i.toolName} (${i.quantity})`)
                          .join(', ')}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="font-bold text-slate-900">
                          {formatCurrency(bill.summary.totalEstimatedBillAmount, cur)}
                        </div>
                        <div className="text-xs text-rose-600 font-medium">
                          Due: {formatCurrency(bill.summary.estimatedTotalDue, cur)}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <BillStatusBadge
                          status={bill.status}
                          returnStatus={bill.returnStatus}
                        />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => onSelectBillForUpdate(bill)}
                          className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                        >
                          Update Bill
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
