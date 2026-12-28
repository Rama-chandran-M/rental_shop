import { useMemo, useState } from 'react';
import {
  Calculator,
  CheckCircle2,
  Clock,
  CreditCard,
  Layers,
  ShieldCheck,
} from 'lucide-react';
import { BillStatusBadge } from '../components/StatusBadge';
import { PublicConfig } from '../types';
import { formatCurrency } from '../utils/formatters';
import {
  calculateLineAmount,
  calculateRentalDuration,
} from '../utils/rentalCalculator';

interface GuidePageProps {
  config: PublicConfig;
}

export function GuidePage({ config }: GuidePageProps) {
  const { baseDayHours, graceHours, minRentalDays } = config.rental;
  const firstCutoff = baseDayHours + graceHours;
  const cur = config.currencySymbol;

  // Interactive rental simulator
  const [simHours, setSimHours] = useState<string>('27');
  const [simRate, setSimRate] = useState<string>('250');
  const [simQty, setSimQty] = useState<string>('1');

  const simResult = useMemo(() => {
    const hours = Math.max(0, Number(simHours) || 0);
    const rate = Math.max(0, Number(simRate) || 0);
    const qty = Math.max(1, Math.floor(Number(simQty) || 1));
    const start = new Date(0);
    const end = new Date(hours * 60 * 60 * 1000);
    const duration = calculateRentalDuration(start, end, config.rental);
    const amount = calculateLineAmount(duration.billedDays, qty, rate);
    return { duration, amount, qty, rate, hours };
  }, [simHours, simRate, simQty, config.rental]);

  const dayBrackets = useMemo(() => {
    return [1, 2, 3, 4, 5].map((day) => {
      const fromHour = day === 1 ? 0 : firstCutoff + (day - 2) * baseDayHours;
      const toHour = firstCutoff + (day - 1) * baseDayHours;
      return {
        day,
        range:
          day === 1
            ? `Up to ${toHour} hrs (${baseDayHours}h + ${graceHours}h grace)`
            : `> ${fromHour} to ${toHour} hrs (${day * baseDayHours}h + ${graceHours}h)`,
      };
    });
  }, [baseDayHours, graceHours, firstCutoff]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-900">
          Bill Statuses & Calculation Guide
        </h2>
        <p className="text-sm text-slate-500">
          Reference guide for how bill statuses transition and how rental days, staggered returns, and due amounts are calculated.
        </p>
      </div>

      {/* 1. Bill Statuses */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-4">
        <div className="flex items-center gap-2 text-slate-900">
          <ShieldCheck className="w-5 h-5 text-amber-500" />
          <h3 className="text-base font-bold uppercase tracking-wide">
            1. Bill Status Lifecycle
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 space-y-2">
            <BillStatusBadge status="OPEN" returnStatus="PENDING" />
            <p className="text-sm font-bold text-slate-900">Initial Rental</p>
            <p className="text-xs text-slate-600 leading-relaxed">
              Every new bill starts as <strong>Open</strong>. Rental time runs from the bill&apos;s Taken Date &amp; Time until each tool is returned.
            </p>
          </div>

          <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 space-y-2">
            <BillStatusBadge status="OPEN" returnStatus="PARTIALLY_RETURNED" />
            <p className="text-sm font-bold text-slate-900">Staggered Returns</p>
            <p className="text-xs text-slate-600 leading-relaxed">
              Customer returned some tools (and optionally paid for them), while other tools are still out. Returned items lock in their days &amp; amount; remaining tools keep running.
            </p>
          </div>

          <div className="p-4 rounded-xl bg-rose-50/70 border border-rose-200 space-y-2">
            <BillStatusBadge status="PARTIAL" returnStatus="ALL_RETURNED" />
            <p className="text-sm font-bold text-slate-900">Unpaid Balance</p>
            <p className="text-xs text-slate-600 leading-relaxed">
              All tools have been returned, but <strong>Paid Amount &lt; Total Bill Amount</strong> (including ₹0 paid-later cases). Tools are closed out, and remaining balance is tracked for later collection.
            </p>
          </div>

          <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-2">
            <BillStatusBadge status="CLOSED" returnStatus="ALL_RETURNED" />
            <p className="text-sm font-bold text-slate-900">Fully Settled</p>
            <p className="text-xs text-slate-600 leading-relaxed">
              All tools have been returned <strong>and</strong> <strong>Paid Amount = Total Bill Amount</strong> (Due Amount = {formatCurrency(0, cur)}). No further action needed.
            </p>
          </div>
        </div>
      </section>

      {/* 2. Rental Day & Grace Period Formula + Simulator */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-4">
          <div className="flex items-center gap-2 text-slate-900">
            <Clock className="w-5 h-5 text-amber-500" />
            <h3 className="text-base font-bold uppercase tracking-wide">
              2. Rental Days &amp; Grace Period Rule
            </h3>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-1">
            <p>
              <strong>Minimum Charge:</strong> {minRentalDays}{' '}
              {minRentalDays === 1 ? 'Day' : 'Days'} (even if returned within a few minutes or hours).
            </p>
            <p>
              <strong>Cycle &amp; Grace:</strong> Each day is{' '}
              <strong>{baseDayHours} hours</strong> with a{' '}
              <strong>{graceHours}-hour grace period</strong> on return.
            </p>
            <p className="font-mono text-[11px] text-slate-600 pt-1">
              If hours ≤ {firstCutoff} → {minRentalDays} day | Else →{' '}
              {minRentalDays} + ceil((hours − {firstCutoff}) / {baseDayHours}) days
            </p>
          </div>

          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-100 text-slate-600 text-xs uppercase">
                <tr>
                  <th className="px-4 py-2.5">Elapsed Hours</th>
                  <th className="px-4 py-2.5 text-right">Billed Days</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {dayBrackets.map((b) => (
                  <tr key={b.day} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 text-slate-700">{b.range}</td>
                    <td className="px-4 py-2.5 text-right font-bold text-slate-900">
                      {b.day} {b.day === 1 ? 'Day' : 'Days'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Live Calculator */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 shadow-xs p-4 sm:p-6 space-y-4">
          <div className="flex items-center gap-2 text-slate-900">
            <Calculator className="w-5 h-5 text-amber-500" />
            <h3 className="text-base font-bold uppercase tracking-wide">
              Quick Rent Estimator
            </h3>
          </div>
          <p className="text-xs text-slate-500">
            Test any duration, daily rate, and quantity using the shop&apos;s active billing formula.
          </p>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                Elapsed Hours
              </label>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="0.5"
                value={simHours}
                onChange={(e) => setSimHours(e.target.value)}
                className="w-full px-3 py-2.5 sm:py-2 border border-slate-300 rounded-xl text-base sm:text-sm font-semibold focus:ring-2 focus:ring-amber-500 outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                  Daily Rate ({cur})
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  value={simRate}
                  onChange={(e) => setSimRate(e.target.value)}
                  className="w-full px-3 py-2.5 sm:py-2 border border-slate-300 rounded-xl text-base sm:text-sm font-semibold focus:ring-2 focus:ring-amber-500 outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                  Quantity
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min="1"
                  value={simQty}
                  onChange={(e) => setSimQty(e.target.value)}
                  className="w-full px-3 py-2.5 sm:py-2 border border-slate-300 rounded-xl text-base sm:text-sm font-semibold focus:ring-2 focus:ring-amber-500 outline-none"
                />
              </div>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-900 text-white space-y-2">
            <div className="flex justify-between text-xs text-slate-300">
              <span>Billed Days</span>
              <span className="font-bold text-white">
                {simResult.duration.billedDays}{' '}
                {simResult.duration.billedDays === 1 ? 'Day' : 'Days'}
              </span>
            </div>
            <div className="flex justify-between text-xs text-slate-300">
              <span>Formula</span>
              <span>
                {simResult.duration.billedDays}d × {simResult.qty} ×{' '}
                {formatCurrency(simResult.rate, cur)}
              </span>
            </div>
            <div className="flex justify-between items-center pt-2 border-t border-slate-700">
              <span className="text-xs font-semibold uppercase text-slate-300">
                Estimated Rent
              </span>
              <span className="text-xl font-extrabold text-amber-400">
                {formatCurrency(simResult.amount, cur)}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Financial Calculations & Return Workflows */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-3">
          <div className="flex items-center gap-2 text-slate-900">
            <Layers className="w-5 h-5 text-amber-500" />
            <h3 className="text-base font-bold uppercase tracking-wide">
              3. Key Amount Formulas
            </h3>
          </div>

          <ul className="space-y-2.5 text-sm text-slate-700">
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                <strong>Line Amount:</strong>{' '}
                <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">
                  Total Days × Quantity × Daily Rate
                </code>
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                <strong>Total Bill Amount:</strong> Sum of all finalized returned rows plus live ongoing amounts for tools still out.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                <strong>Due Amount:</strong>{' '}
                <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">
                  Total Bill Amount − Paid Amount
                </code>
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                <strong>Row Paid &amp; Balance Due:</strong> Payments collected with a return match that return&apos;s rows first; separate or remaining payments are applied FIFO to older unpaid rows.
              </span>
            </li>
          </ul>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-3">
          <div className="flex items-center gap-2 text-slate-900">
            <CreditCard className="w-5 h-5 text-amber-500" />
            <h3 className="text-base font-bold uppercase tracking-wide">
              4. Return &amp; Payment Options
            </h3>
          </div>

          <ul className="space-y-2.5 text-sm text-slate-700">
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                <strong>Collect Return:</strong> Return all or selected tools (e.g., 1 out of 3 tools today) and collect full, partial, or {formatCurrency(0, cur)} payment via <strong>Cash</strong> or <strong>UPI</strong>.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                <strong>Add Payment Only:</strong> Collect money towards unpaid returned items or active rentals without marking any remaining tools as returned.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                <strong>Rate Snapshot Integrity:</strong> Each bill stores the tool&apos;s daily rate at rental time, so future price updates in Tools Catalog never alter existing bills.
              </span>
            </li>
          </ul>
        </div>
      </section>
    </div>
  );
}
