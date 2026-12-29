import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Banknote, Plus, Smartphone, Trash2, Wrench } from 'lucide-react';
import { QuickAddToolModal } from '../components/QuickAddToolModal';
import { api } from '../services/api';
import { Bill, IdCardType, PaymentMethod, PublicConfig, Tool } from '../types';
import { formatCurrency, toDateTimeLocalValue } from '../utils/formatters';

interface NewBillPageProps {
  config: PublicConfig;
  onBillCreated: (bill: Bill) => void;
}

interface LineItemDraft {
  toolId: string;
  quantity: number;
}

function stripDateFromBillNo(fullBillNo: string): string {
  return fullBillNo.replace(/-\d{8}-/, '-');
}

function buildDbBillNo(
  displayBillNo: string,
  refDate: Date,
  prefix: string,
): string {
  const cleaned = displayBillNo.trim().toUpperCase();
  if (!cleaned) return '';
  if (/-\d{8}-/.test(cleaned)) {
    return cleaned;
  }
  const yyyy = refDate.getFullYear();
  const mm = String(refDate.getMonth() + 1).padStart(2, '0');
  const dd = String(refDate.getDate()).padStart(2, '0');
  const dateKey = `${yyyy}${mm}${dd}`;

  const dashIdx = cleaned.indexOf('-');
  if (dashIdx > 0) {
    const head = cleaned.slice(0, dashIdx);
    const tail = cleaned.slice(dashIdx + 1);
    return `${head}-${dateKey}-${tail}`;
  }
  return `${prefix.toUpperCase()}-${dateKey}-${cleaned}`;
}

export function NewBillPage({ config, onBillCreated }: NewBillPageProps) {
  const [tools, setTools] = useState<Tool[]>([]);
  const [billNo, setBillNo] = useState('');
  const [suggestedDisplayBillNo, setSuggestedDisplayBillNo] = useState('');
  const [rentedAt, setRentedAt] = useState(() => toDateTimeLocalValue(new Date()));
  const [customerName, setCustomerName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [idCardType, setIdCardType] = useState<IdCardType>('AADHAAR');
  const [idCardNumber, setIdCardNumber] = useState('');
  const [advanceAmountInput, setAdvanceAmountInput] = useState('0');
  const [advancePaymentMethod, setAdvancePaymentMethod] =
    useState<PaymentMethod>('CASH');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<LineItemDraft[]>([
    { toolId: '', quantity: 1 },
  ]);

  const [showAddToolModal, setShowAddToolModal] = useState(false);
  const [loadingTools, setLoadingTools] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    async function init() {
      setLoadingTools(true);
      try {
        const [toolsRes, billNoRes] = await Promise.all([
          api.getTools({ activeOnly: true }),
          api.previewNextBillNo(),
        ]);
        setTools(toolsRes);
        const displayNo = stripDateFromBillNo(billNoRes.nextBillNo);
        setBillNo(displayNo);
        setSuggestedDisplayBillNo(displayNo);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load tools');
      } finally {
        setLoadingTools(false);
      }
    }
    init();
  }, []);

  const refreshSuggestedBillNo = async (dateValue: string) => {
    try {
      const parsed = new Date(dateValue);
      const res = await api.previewNextBillNo(
        Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString(),
      );
      const displayNo = stripDateFromBillNo(res.nextBillNo);
      setSuggestedDisplayBillNo(displayNo);
      if (!billNo || billNo.trim().toUpperCase() === suggestedDisplayBillNo) {
        setBillNo(displayNo);
      }
    } catch {
      // keep existing value
    }
  };

  const dailyEstimate = useMemo(() => {
    return items.reduce((sum, line) => {
      const tool = tools.find((t) => t._id === line.toolId);
      if (!tool) return sum;
      return sum + tool.dailyRate * line.quantity;
    }, 0);
  }, [items, tools]);

  const hasUnselectedTool = items.some((row) => !row.toolId);

  const handleAddRow = () => {
    if (hasUnselectedTool) {
      setError('Please select a tool in the current card before adding another.');
      return;
    }
    setError('');
    setItems((prev) => [...prev, { toolId: '', quantity: 1 }]);
  };

  const handleRemoveRow = (index: number) => {
    setItems((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleRowChange = (
    index: number,
    patch: Partial<LineItemDraft>,
  ) => {
    setItems((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, ...patch } : row)),
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    const validItems = items.filter((i) => i.toolId && i.quantity >= 1);
    if (validItems.length === 0) {
      setError('Please select at least one tool and valid quantity.');
      return;
    }

    if (!/^\d{10}$/.test(mobileNumber)) {
      setError('Mobile number must be exactly 10 digits.');
      return;
    }

    const rentedDate = new Date(rentedAt);
    if (Number.isNaN(rentedDate.getTime())) {
      setError('Please enter a valid rental date and time.');
      return;
    }

    const parsedAdvance = Number(advanceAmountInput || 0);
    if (Number.isNaN(parsedAdvance) || parsedAdvance < 0) {
      setError('Advance amount must be 0 or greater.');
      return;
    }

    setSubmitting(true);
    try {
      const trimmedDisplay = billNo.trim().toUpperCase();
      const resolvedBillNo =
        !trimmedDisplay || trimmedDisplay === suggestedDisplayBillNo
          ? undefined
          : buildDbBillNo(trimmedDisplay, rentedDate, config.billPrefix);

      const created = await api.createBill({
        billNo: resolvedBillNo,
        customerName: customerName.trim(),
        customerAddress: customerAddress.trim(),
        mobileNumber: mobileNumber.trim(),
        idCardType,
        idCardNumber: idCardNumber.trim() || undefined,
        rentedAt: rentedDate.toISOString(),
        items: validItems,
        advanceAmount: parsedAdvance > 0 ? parsedAdvance : undefined,
        advancePaymentMethod:
          parsedAdvance > 0 ? advancePaymentMethod : undefined,
        notes: notes.trim() || undefined,
      });

      setCustomerName('');
      setMobileNumber('');
      setCustomerAddress('');
      setIdCardNumber('');
      setAdvanceAmountInput('0');
      setAdvancePaymentMethod('CASH');
      setNotes('');
      setItems([{ toolId: '', quantity: 1 }]);
      setSuccessMsg(`Bill ${created.billNo} created with status OPEN.`);
      onBillCreated(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create bill');
    } finally {
      setSubmitting(false);
    }
  };

  const cur = config.currencySymbol;

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-900">
          Create New Rental Bill
        </h2>
        <p className="text-sm text-slate-500">
          Bill opens immediately with status <span className="font-semibold text-amber-700">OPEN</span>. Default date & time is current and can be modified.
        </p>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-medium">
          {error}
        </div>
      )}

      {successMsg && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm font-medium">
          {successMsg}
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        autoComplete="off"
        className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 sm:p-6 space-y-5 sm:space-y-6"
      >
        {/* Bill No & Date Time */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase mb-1.5">
              Bill No *
            </label>
            <input
              type="text"
              name="bill_no_input"
              autoComplete="off"
              required
              value={billNo}
              onChange={(e) => setBillNo(e.target.value)}
              placeholder={`${config.billPrefix}-0001`}
              className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-base sm:text-sm font-bold text-slate-900 focus:ring-2 focus:ring-amber-500 outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase mb-1.5">
              Rental Date & Time *
            </label>
            <input
              type="datetime-local"
              required
              value={rentedAt}
              onChange={(e) => {
                setRentedAt(e.target.value);
                refreshSuggestedBillNo(e.target.value);
              }}
              className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-base sm:text-sm font-medium text-slate-900 focus:ring-2 focus:ring-amber-500 outline-none"
            />
          </div>
        </div>

        {/* Customer Info */}
        <div className="border-t border-slate-200 pt-5 space-y-4">
          <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wide">
            Customer Details
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase mb-1.5">
                Customer Name *
              </label>
              <input
                type="text"
                name="customer_name"
                autoComplete="off"
                required
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Enter full name"
                className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-base sm:text-sm focus:ring-2 focus:ring-amber-500 outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase mb-1.5">
                Mobile Number (10 digits) *
              </label>
              <input
                type="tel"
                name="customer_mobile"
                autoComplete="off"
                inputMode="numeric"
                pattern="\d{10}"
                maxLength={10}
                required
                value={mobileNumber}
                onChange={(e) =>
                  setMobileNumber(e.target.value.replace(/\D/g, '').slice(0, 10))
                }
                placeholder="10-digit mobile number"
                className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-base sm:text-sm focus:ring-2 focus:ring-amber-500 outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase mb-1.5">
              Customer Address *
            </label>
            <textarea
              name="customer_address"
              autoComplete="off"
              required
              rows={2}
              value={customerAddress}
              onChange={(e) => setCustomerAddress(e.target.value)}
              placeholder="House/Site address"
              className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-base sm:text-sm focus:ring-2 focus:ring-amber-500 outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase mb-1.5">
                ID Card Type *
              </label>
              <select
                name="id_card_type"
                value={idCardType}
                onChange={(e) => setIdCardType(e.target.value as IdCardType)}
                className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-base sm:text-sm bg-white focus:ring-2 focus:ring-amber-500 outline-none"
              >
                <option value="AADHAAR">Aadhaar Card</option>
                <option value="DRIVING_LICENSE">Driving License</option>
                <option value="VOTER_ID">Voter ID</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase mb-1.5">
                ID Card Number (Optional)
              </label>
              <input
                type="text"
                name="id_card_number"
                autoComplete="off"
                value={idCardNumber}
                onChange={(e) => setIdCardNumber(e.target.value)}
                placeholder="Last 4 digits or ID number"
                className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-base sm:text-sm focus:ring-2 focus:ring-amber-500 outline-none"
              />
            </div>
          </div>
        </div>

        {/* Tools Selection */}
        <div className="border-t border-slate-200 pt-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wide">
              Tools to Rent
            </h3>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowAddToolModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Wrench className="w-3.5 h-3.5" /> + Quick Add Tool
              </button>
              <button
                type="button"
                disabled={hasUnselectedTool || tools.length === 0}
                title={
                  hasUnselectedTool
                    ? 'Select a tool in the open card first'
                    : 'Add another tool'
                }
                onClick={handleAddRow}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Another Tool
              </button>
            </div>
          </div>

          {loadingTools ? (
            <p className="text-sm text-slate-500 py-3">Loading tools catalog...</p>
          ) : tools.length === 0 ? (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-900 flex items-center justify-between">
              <span>No tools found in inventory yet. Add your first tool to create a bill.</span>
              <button
                type="button"
                onClick={() => setShowAddToolModal(true)}
                className="px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950 font-bold text-xs cursor-pointer"
              >
                Add Tool Now
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {items.map((row, idx) => {
                const selectedTool = tools.find((t) => t._id === row.toolId);
                return (
                  <div
                    key={idx}
                    className="grid grid-cols-12 gap-2.5 items-center bg-slate-50 p-3 rounded-xl border border-slate-200"
                  >
                    <div className="col-span-12 sm:col-span-6">
                      <label className="block text-[11px] font-semibold text-slate-500 uppercase mb-1">
                        Tool Name
                      </label>
                      <select
                        required
                        value={row.toolId}
                        onChange={(e) =>
                          handleRowChange(idx, { toolId: e.target.value })
                        }
                        className="w-full px-3 py-2.5 sm:py-2 border border-slate-300 rounded-lg text-base sm:text-sm bg-white focus:ring-2 focus:ring-amber-500 outline-none"
                      >
                        <option value="">Select tool to rent...</option>
                        {tools.map((tool) => (
                          <option key={tool._id} value={tool._id}>
                            {tool.name} — {formatCurrency(tool.dailyRate, cur)}/day
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="col-span-6 sm:col-span-3">
                      <label className="block text-[11px] font-semibold text-slate-500 uppercase mb-1">
                        Qty
                      </label>
                      <div className="flex items-center">
                        <button
                          type="button"
                          onClick={() =>
                            handleRowChange(idx, {
                              quantity: Math.max(1, row.quantity - 1),
                            })
                          }
                          className="px-3 py-2 border border-slate-300 bg-white rounded-l-lg text-sm font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          −
                        </button>
                        <input
                          type="number"
                          min={1}
                          required
                          value={row.quantity}
                          onChange={(e) =>
                            handleRowChange(idx, {
                              quantity: Math.max(1, Number(e.target.value) || 1),
                            })
                          }
                          className="w-full min-w-0 px-2 py-2 border-y border-slate-300 text-center text-base sm:text-sm font-semibold bg-white focus:ring-2 focus:ring-amber-500 outline-none"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            handleRowChange(idx, {
                              quantity: row.quantity + 1,
                            })
                          }
                          className="px-3 py-2 border border-slate-300 bg-white rounded-r-lg text-sm font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                    </div>

                    <div className="col-span-4 sm:col-span-2 text-right">
                      <label className="block text-[11px] font-semibold text-slate-500 uppercase mb-1">
                        Day Rent
                      </label>
                      <div className="py-2 text-sm font-bold text-slate-900">
                        {selectedTool
                          ? formatCurrency(selectedTool.dailyRate * row.quantity, cur)
                          : formatCurrency(0, cur)}
                      </div>
                    </div>

                    <div className="col-span-2 sm:col-span-1 flex justify-end pt-4">
                      {items.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveRow(idx)}
                          className="p-2 text-slate-400 hover:text-rose-600 cursor-pointer"
                          title="Remove tool row"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Advance Payment (Optional) */}
        <div className="border-t border-slate-200 pt-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wide">
            Advance Payment (Optional)
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase mb-1.5">
                Advance Paid ({cur})
              </label>
              <input
                type="number"
                name="advance_paid_amount"
                autoComplete="off"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={advanceAmountInput}
                onFocus={(e) => {
                  if (e.target.value === '0') setAdvanceAmountInput('');
                }}
                onBlur={(e) => {
                  if (e.target.value.trim() === '') setAdvanceAmountInput('0');
                }}
                onChange={(e) => setAdvanceAmountInput(e.target.value)}
                placeholder="0"
                className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-base sm:text-sm font-bold text-slate-900 focus:ring-2 focus:ring-amber-500 outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase mb-1.5">
                Payment Mode
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setAdvancePaymentMethod('CASH')}
                  className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border text-sm font-semibold cursor-pointer transition ${
                    advancePaymentMethod === 'CASH'
                      ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <Banknote className="w-4 h-4" /> Cash
                </button>
                <button
                  type="button"
                  onClick={() => setAdvancePaymentMethod('UPI')}
                  className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border text-sm font-semibold cursor-pointer transition ${
                    advancePaymentMethod === 'UPI'
                      ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <Smartphone className="w-4 h-4" /> UPI
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Notes & Summary Footer */}
        <div className="border-t border-slate-200 pt-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex-1">
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional notes (e.g., site location, accessories)"
              className="w-full px-3.5 py-2.5 sm:py-2 border border-slate-300 rounded-xl text-base sm:text-sm focus:ring-2 focus:ring-amber-500 outline-none"
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4">
            <div className="flex sm:block items-center justify-between sm:text-right bg-slate-50 sm:bg-transparent p-3 sm:p-0 rounded-xl border sm:border-0 border-slate-200">
              <p className="text-xs text-slate-500">Minimum 1-Day Rate</p>
              <p className="text-xl font-extrabold text-slate-900">
                {formatCurrency(dailyEstimate, cur)}
              </p>
              {Number(advanceAmountInput || 0) > 0 && (
                <p className="text-xs font-semibold text-emerald-700">
                  Advance: {formatCurrency(Number(advanceAmountInput || 0), cur)}
                </p>
              )}
            </div>
            <button
              type="submit"
              disabled={submitting || tools.length === 0}
              className="w-full sm:w-auto px-6 py-3.5 sm:py-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-sm shadow-sm disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'Creating Bill...' : 'Create Open Bill'}
            </button>
          </div>
        </div>
      </form>

      {showAddToolModal && (
        <QuickAddToolModal
          currencySymbol={cur}
          onClose={() => setShowAddToolModal(false)}
          onCreated={(created) => {
            setTools((prev) =>
              [...prev, created].sort((a, b) => a.name.localeCompare(b.name)),
            );
            setItems((prev) => {
              const emptyIdx = prev.findIndex((r) => !r.toolId);
              if (emptyIdx !== -1) {
                return prev.map((r, i) =>
                  i === emptyIdx ? { ...r, toolId: created._id } : r,
                );
              }
              return [...prev, { toolId: created._id, quantity: 1 }];
            });
            setShowAddToolModal(false);
          }}
        />
      )}
    </div>
  );
}
