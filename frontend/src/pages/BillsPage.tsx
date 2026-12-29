import { useEffect, useState } from 'react';
import { Calendar, RefreshCw, Search, X } from 'lucide-react';
import { BillStatusBadge } from '../components/StatusBadge';
import { api } from '../services/api';
import { Bill, BillStatus, PublicConfig } from '../types';
import { formatCurrency, formatDateTime } from '../utils/formatters';

interface BillsPageProps {
  config: PublicConfig;
  onSelectBillForUpdate: (bill: Bill) => void;
  refreshToken: number;
  lastUpdatedBill?: Bill | null;
}

type DateFilterType = 'ALL' | 'TODAY' | 'YESTERDAY' | 'CUSTOM';

const statusTabs: Array<{ id: 'ALL' | BillStatus; label: string }> = [
  { id: 'ALL', label: 'All' },
  { id: 'OPEN', label: 'Open' },
  { id: 'PARTIAL', label: 'Partial' },
  { id: 'CLOSED', label: 'Closed' },
];

const dateTabs: Array<{ id: DateFilterType; label: string }> = [
  { id: 'ALL', label: 'All Dates' },
  { id: 'TODAY', label: 'Today' },
  { id: 'YESTERDAY', label: 'Yesterday' },
  { id: 'CUSTOM', label: 'Select Date' },
];

function toDateInputValue(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate(),
  )}`;
}

function getLocalDayRange(
  mode: DateFilterType,
  customDateStr: string,
): { createdFrom?: string; createdTo?: string } {
  if (mode === 'ALL') return {};

  let target: Date;
  if (mode === 'TODAY') {
    target = new Date();
  } else if (mode === 'YESTERDAY') {
    target = new Date();
    target.setDate(target.getDate() - 1);
  } else {
    if (!customDateStr) return {};
    const [y, m, d] = customDateStr.split('-').map(Number);
    if (!y || !m || !d) return {};
    target = new Date(y, m - 1, d);
  }

  const start = new Date(
    target.getFullYear(),
    target.getMonth(),
    target.getDate(),
    0,
    0,
    0,
    0,
  );
  const end = new Date(
    target.getFullYear(),
    target.getMonth(),
    target.getDate(),
    23,
    59,
    59,
    999,
  );

  return {
    createdFrom: start.toISOString(),
    createdTo: end.toISOString(),
  };
}

export function BillsPage({
  config,
  onSelectBillForUpdate,
  refreshToken,
  lastUpdatedBill,
}: BillsPageProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | BillStatus>('ALL');
  const [dateFilter, setDateFilter] = useState<DateFilterType>('ALL');
  const [customDate, setCustomDate] = useState(() => toDateInputValue(new Date()));
  const [bills, setBills] = useState<Bill[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!lastUpdatedBill) return;
    setBills((prev) =>
      prev.map((b) => (b._id === lastUpdatedBill._id ? lastUpdatedBill : b)),
    );
  }, [lastUpdatedBill]);

  const fetchBills = async (
    q: string,
    st: 'ALL' | BillStatus,
    df: DateFilterType,
    cd: string,
  ) => {
    setLoading(true);
    setError('');
    const range = getLocalDayRange(df, cd);
    try {
      const res = await api.getBills({
        search: q.trim(),
        status: st,
        ...range,
      });
      setBills(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load bills';
      // Fallback if backend has not yet deployed createdFrom/createdTo support
      if (
        (range.createdFrom || range.createdTo) &&
        msg.includes('createdFrom should not exist')
      ) {
        try {
          const allRes = await api.getBills({
            search: q.trim(),
            status: st,
          });
          const fromTs = range.createdFrom
            ? new Date(range.createdFrom).getTime()
            : -Infinity;
          const toTs = range.createdTo
            ? new Date(range.createdTo).getTime()
            : Infinity;
          setBills(
            allRes.filter((b) => {
              const ts = new Date(b.createdAt).getTime();
              return ts >= fromTs && ts <= toTs;
            }),
          );
          return;
        } catch (fallbackErr) {
          setBills([]);
          setError(
            fallbackErr instanceof Error
              ? fallbackErr.message
              : 'Failed to load bills',
          );
          return;
        }
      }
      setBills([]);
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchBills(search, statusFilter, dateFilter, customDate);
    }, 200);
    return () => clearTimeout(timer);
  }, [search, statusFilter, dateFilter, customDate, refreshToken]);

  const cur = config.currencySymbol;

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900">
            Bills, Returns &amp; Payments
          </h2>
          <p className="text-xs sm:text-sm text-slate-500">
            Search by Bill No, Customer Name, or Mobile Number and tap{' '}
            <span className="font-semibold text-slate-800">Update Bill</span>.
          </p>
        </div>

        <button
          type="button"
          onClick={() => fetchBills(search, statusFilter, dateFilter, customDate)}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-2 rounded-xl border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          <RefreshCw className="w-4 h-4" /> Refresh Live Rent
        </button>
      </div>

      {/* Search & Filter Bar */}
      <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3">
        <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Bill No, Name, or Mobile..."
              className="w-full pl-10 pr-9 py-2.5 border border-slate-300 rounded-xl text-base sm:text-sm focus:ring-2 focus:ring-amber-500 outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-4 md:flex gap-1.5">
            {statusTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-2.5 sm:px-3.5 py-2 rounded-xl text-xs font-semibold transition cursor-pointer text-center ${
                  statusFilter === tab.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Created Date Filter Row */}
        <div className="pt-2.5 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="grid grid-cols-4 sm:flex gap-1.5">
            {dateTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setDateFilter(tab.id)}
                className={`px-2 sm:px-3 py-2 rounded-xl text-xs font-semibold transition cursor-pointer text-center ${
                  dateFilter === tab.id
                    ? 'bg-amber-500 text-slate-950 font-bold'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {dateFilter === 'CUSTOM' && (
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-slate-400 shrink-0" />
              <input
                type="date"
                value={customDate}
                onChange={(e) => setCustomDate(e.target.value)}
                className="w-full sm:w-auto px-3 py-2 border border-slate-300 rounded-xl text-base sm:text-xs font-medium bg-white focus:ring-2 focus:ring-amber-500 outline-none"
              />
            </div>
          )}
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
          {error}
        </div>
      )}

      {/* Results List */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Searching bills...
          </div>
        ) : bills.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No bills match your search criteria.
          </div>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-slate-200">
              {bills.map((bill) => (
                <div key={bill._id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-500">
                        {bill.billNo}
                      </p>
                      <p className="font-bold text-slate-900 text-base truncate">
                        {bill.customerName}
                      </p>
                      <p className="text-xs text-slate-500">{bill.mobileNumber}</p>
                    </div>
                    <BillStatusBadge
                      status={bill.status}
                      returnStatus={bill.returnStatus}
                    />
                  </div>

                  <div className="text-xs text-slate-700 bg-slate-50 p-2.5 rounded-xl border border-slate-200 space-y-1">
                    {bill.items.map((item) => (
                      <div key={item._id} className="flex justify-between gap-2">
                        <span className="font-medium">
                          {item.toolName} × {item.quantity}
                        </span>
                        {item.returnedQuantity > 0 && (
                          <span className="text-emerald-700 font-semibold shrink-0">
                            {item.returnedQuantity} returned
                          </span>
                        )}
                      </div>
                    ))}
                    <div className="pt-1 border-t border-slate-200 text-slate-500 flex justify-between gap-2">
                      <span>Taken: {formatDateTime(bill.rentedAt)}</span>
                      {bill.status !== 'CLOSED' && (
                        <span className="font-bold text-amber-800 shrink-0">
                          {bill.summary.currentBilledDays}d ({bill.summary.humanDuration})
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-center bg-slate-50/70 rounded-xl p-2 border border-slate-200">
                    <div>
                      <p className="text-[10px] uppercase text-slate-500 font-semibold">
                        Bill Amt
                      </p>
                      <p className="text-sm font-bold text-slate-900">
                        {formatCurrency(bill.summary.totalEstimatedBillAmount, cur)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase text-emerald-700 font-semibold">
                        Paid
                      </p>
                      <p className="text-sm font-bold text-emerald-700">
                        {formatCurrency(bill.paidAmount, cur)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase text-rose-600 font-semibold">
                        Due
                      </p>
                      <p
                        className={`text-sm font-bold ${
                          bill.summary.estimatedTotalDue > 0
                            ? 'text-rose-600'
                            : 'text-slate-400'
                        }`}
                      >
                        {formatCurrency(bill.summary.estimatedTotalDue, cur)}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectBillForUpdate(bill)}
                    className={`w-full py-2.5 rounded-xl text-sm font-bold cursor-pointer ${
                      bill.status === 'CLOSED'
                        ? 'border border-slate-300 text-slate-700 hover:bg-slate-100'
                        : 'bg-amber-500 hover:bg-amber-600 text-slate-950 shadow-xs'
                    }`}
                  >
                    {bill.status === 'CLOSED' ? 'View Bill' : 'Update Bill'}
                  </button>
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
                    <th className="px-4 py-3">Days / Elapsed</th>
                    <th className="px-4 py-3">Tools</th>
                    <th className="px-4 py-3 text-right">Bill Amount</th>
                    <th className="px-4 py-3 text-right">Paid / Due</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {bills.map((bill) => (
                    <tr key={bill._id} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3 font-bold text-slate-900 whitespace-nowrap">
                        {bill.billNo}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">
                          {bill.customerName}
                        </div>
                        <div className="text-xs text-slate-500">
                          {bill.mobileNumber}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                        {formatDateTime(bill.rentedAt)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {bill.status === 'CLOSED' ? (
                          <span className="text-xs text-slate-500">
                            Settled on {formatDateTime(bill.closedAt)}
                          </span>
                        ) : (
                          <div>
                            <div className="font-bold text-amber-800">
                              {bill.summary.currentBilledDays}{' '}
                              {bill.summary.currentBilledDays === 1 ? 'Day' : 'Days'}
                            </div>
                            <div className="text-xs text-slate-500">
                              {bill.summary.humanDuration}
                            </div>
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700 max-w-xs">
                        {bill.items.map((item) => (
                          <div key={item._id}>
                            {item.toolName} × {item.quantity}{' '}
                            {item.returnedQuantity > 0 && (
                              <span className="text-emerald-700 font-medium">
                                ({item.returnedQuantity} ret)
                              </span>
                            )}
                          </div>
                        ))}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-slate-900 whitespace-nowrap">
                        {formatCurrency(bill.summary.totalEstimatedBillAmount, cur)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="text-xs text-emerald-700 font-semibold">
                          Paid: {formatCurrency(bill.paidAmount, cur)}
                        </div>
                        <div
                          className={`text-xs font-bold ${
                            bill.summary.estimatedTotalDue > 0
                              ? 'text-rose-600'
                              : 'text-slate-400'
                          }`}
                        >
                          Due: {formatCurrency(bill.summary.estimatedTotalDue, cur)}
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <BillStatusBadge
                          status={bill.status}
                          returnStatus={bill.returnStatus}
                        />
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onSelectBillForUpdate(bill)}
                          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                            bill.status === 'CLOSED'
                              ? 'border border-slate-300 text-slate-700 hover:bg-slate-100'
                              : 'bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold shadow-xs'
                          }`}
                        >
                          {bill.status === 'CLOSED' ? 'View Bill' : 'Update Bill'}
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
