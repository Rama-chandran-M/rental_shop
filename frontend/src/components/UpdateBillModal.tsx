import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  Banknote,
  CheckCircle2,
  Pencil,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../services/api';
import { Bill, PaymentMethod, PaymentRecord, PublicConfig } from '../types';
import {
  formatCurrency,
  formatDateTime,
  formatIdCardType,
  toDateTimeLocalValue,
} from '../utils/formatters';
import {
  calculateLineAmount,
  calculateRentalDuration,
} from '../utils/rentalCalculator';
import { BillStatusBadge } from './StatusBadge';

interface UpdateBillModalProps {
  bill: Bill;
  config: PublicConfig;
  onClose: () => void;
  onUpdated: (updatedBill: Bill) => void;
  onBillChanged?: (updatedBill: Bill) => void;
}

export function UpdateBillModal({
  bill,
  config,
  onClose,
  onUpdated,
  onBillChanged,
}: UpdateBillModalProps) {
  const [returnedAtInput, setReturnedAtInput] = useState<string>(() =>
    toDateTimeLocalValue(new Date()),
  );
  const [returnQuantities, setReturnQuantities] = useState<Record<string, number>>(
    () => {
      const initial: Record<string, number> = {};
      for (const item of bill.items) {
        initial[item._id] = item.remainingQuantity;
      }
      return initial;
    },
  );
  const [showSettlementPanel, setShowSettlementPanel] = useState<boolean>(
    bill.status === 'PARTIAL',
  );
  const [settlementMode, setSettlementMode] = useState<'return' | 'payment_only'>(
    bill.status === 'PARTIAL' ? 'payment_only' : 'return',
  );
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [amountCollectedInput, setAmountCollectedInput] = useState<string>('');
  const [hasEditedAmount, setHasEditedAmount] = useState(false);
  const [paymentNote, setPaymentNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Inline payment editing state
  const [editingPaymentId, setEditingPaymentId] = useState<string | null>(null);
  const [editPayAmount, setEditPayAmount] = useState('');
  const [editPayMethod, setEditPayMethod] = useState<PaymentMethod>('CASH');
  const [editPayDate, setEditPayDate] = useState('');
  const [editPayNote, setEditPayNote] = useState('');
  const [editReturnQuantities, setEditReturnQuantities] = useState<
    Record<string, number>
  >({});
  const [savingPaymentEdit, setSavingPaymentEdit] = useState(false);

  useEffect(() => {
    if (bill.status === 'PARTIAL') {
      setShowSettlementPanel(true);
      setSettlementMode('payment_only');
    } else if (bill.status === 'OPEN' && bill.returnStatus !== 'ALL_RETURNED') {
      setSettlementMode('return');
    }
  }, [bill.status, bill.returnStatus]);

  const getLinkedReturnEvents = (p: PaymentRecord) => {
    if (p.linkedReturnEventIds && p.linkedReturnEventIds.length > 0) {
      const idSet = new Set(p.linkedReturnEventIds);
      return bill.returnEvents.filter((ev) => idSet.has(ev._id));
    }
    return bill.returnEvents.filter((ev) => ev.paymentId === p._id);
  };

  const syncReturnQuantitiesFromBill = (targetBill: Bill) => {
    const synced: Record<string, number> = {};
    for (const item of targetBill.items) {
      synced[item._id] = item.remainingQuantity;
    }
    setReturnQuantities(synced);
  };

  const startEditPayment = (p: PaymentRecord) => {
    setError('');
    setEditingPaymentId(p._id);
    setEditPayAmount(String(p.amount));
    setEditPayMethod(p.method);
    setEditPayDate(toDateTimeLocalValue(new Date(p.paidAt)));
    setEditPayNote(p.note || '');

    const linkedEvents = getLinkedReturnEvents(p);
    const initialReturns: Record<string, number> = {};
    for (const item of bill.items) {
      initialReturns[item._id] = linkedEvents
        .filter((ev) => ev.itemId === item._id)
        .reduce((sum, ev) => sum + ev.quantityReturned, 0);
    }
    setEditReturnQuantities(initialReturns);
  };

  const handleEditReturnQtyChange = (
    itemId: string,
    nextQty: number,
    maxQty: number,
  ) => {
    const clamped = Math.max(0, Math.min(maxQty, Math.floor(nextQty)));
    setEditReturnQuantities((prev) => ({ ...prev, [itemId]: clamped }));
  };

  const rentedAtDate = useMemo(() => new Date(bill.rentedAt), [bill.rentedAt]);

  const editingPaymentMeta = useMemo(() => {
    if (!editingPaymentId) return null;
    const payment = bill.payments.find((p) => p._id === editingPaymentId);
    if (!payment) return null;

    const linkedEvents = getLinkedReturnEvents(payment);
    const hasToolReturns = linkedEvents.length > 0;
    const parsed = new Date(editPayDate);
    const validDate = Number.isNaN(parsed.getTime())
      ? new Date(payment.paidAt)
      : parsed;
    const isBeforeRent = validDate.getTime() < rentedAtDate.getTime();
    const editDuration = calculateRentalDuration(
      rentedAtDate,
      isBeforeRent ? rentedAtDate : validDate,
      config.rental,
    );

    const editableItems = hasToolReturns
      ? bill.items
          .map((item) => {
            const currLinkedQty = linkedEvents
              .filter((ev) => ev.itemId === item._id)
              .reduce((sum, ev) => sum + ev.quantityReturned, 0);
            const maxEditableQty = item.remainingQuantity + currLinkedQty;
            const qty = Math.min(
              maxEditableQty,
              Math.max(0, editReturnQuantities[item._id] ?? currLinkedQty),
            );
            const lineAmount = calculateLineAmount(
              editDuration.billedDays,
              qty,
              item.dailyRate,
            );
            return {
              item,
              currLinkedQty,
              maxEditableQty,
              qty,
              lineAmount,
            };
          })
          .filter(
            (entry) =>
              entry.currLinkedQty > 0 || entry.item.remainingQuantity > 0,
          )
      : [];

    const totalEditReturnQty = editableItems.reduce(
      (sum, entry) => sum + entry.qty,
      0,
    );
    const editReturnSubtotal = Number(
      editableItems
        .reduce((sum, entry) => sum + entry.lineAmount, 0)
        .toFixed(2),
    );

    return {
      hasToolReturns,
      isBeforeRent,
      editDuration,
      editableItems,
      totalEditReturnQty,
      editReturnSubtotal,
    };
  }, [
    editingPaymentId,
    bill.payments,
    bill.returnEvents,
    bill.items,
    editPayDate,
    editReturnQuantities,
    rentedAtDate,
    config.rental,
  ]);

  const handleSavePaymentEdit = async (paymentId: string) => {
    setError('');
    const amt = Number(editPayAmount === '' ? 0 : editPayAmount);
    const hasReturns = Boolean(editingPaymentMeta?.hasToolReturns);

    if (Number.isNaN(amt) || (!hasReturns && amt <= 0) || (hasReturns && amt < 0)) {
      setError(
        hasReturns
          ? 'Payment amount must be 0 or greater.'
          : 'Payment amount must be greater than 0.',
      );
      return;
    }

    if (
      hasReturns &&
      amt === 0 &&
      (editingPaymentMeta?.totalEditReturnQty ?? 0) === 0
    ) {
      setError(
        'Keep at least one returned tool, enter a payment amount > 0, or click Delete.',
      );
      return;
    }

    const parsedDate = new Date(editPayDate);
    if (Number.isNaN(parsedDate.getTime())) {
      setError('Please enter a valid payment date and time.');
      return;
    }

    if (
      editingPaymentMeta?.hasToolReturns &&
      editingPaymentMeta.totalEditReturnQty > 0 &&
      parsedDate.getTime() < rentedAtDate.getTime()
    ) {
      setError('Return date and time cannot be earlier than rented date and time.');
      return;
    }

    const returnsPayload = editingPaymentMeta?.hasToolReturns
      ? editingPaymentMeta.editableItems
          .filter((entry) => entry.qty > 0)
          .map((entry) => ({
            itemId: entry.item._id,
            quantity: entry.qty,
          }))
      : undefined;

    setSavingPaymentEdit(true);
    try {
      const updated = await api.updatePayment(bill._id, paymentId, {
        amount: amt,
        method: editPayMethod,
        paidAt: parsedDate.toISOString(),
        note: editPayNote.trim(),
        ...(returnsPayload !== undefined ? { returns: returnsPayload } : {}),
      });
      setEditingPaymentId(null);
      setHasEditedAmount(false);
      syncReturnQuantitiesFromBill(updated);
      if (onBillChanged) {
        onBillChanged(updated);
      } else {
        onUpdated(updated);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update payment');
    } finally {
      setSavingPaymentEdit(false);
    }
  };

  const handleDeletePayment = async (p: PaymentRecord) => {
    const linkedEvents = getLinkedReturnEvents(p);
    const confirmMsg =
      linkedEvents.length > 0
        ? p.amount === 0
          ? 'Delete this tool return entry and mark those tool(s) as out again?'
          : 'Delete this payment record and reverse its marked tool return(s)?'
        : 'Delete this payment record?';

    if (!window.confirm(confirmMsg)) return;
    setError('');
    setSavingPaymentEdit(true);
    try {
      const updated = await api.deletePayment(bill._id, p._id);
      setEditingPaymentId(null);
      setHasEditedAmount(false);
      syncReturnQuantitiesFromBill(updated);
      if (onBillChanged) {
        onBillChanged(updated);
      } else {
        onUpdated(updated);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete payment');
    } finally {
      setSavingPaymentEdit(false);
    }
  };

  const returnDate = useMemo(() => {
    const d = new Date(returnedAtInput);
    return Number.isNaN(d.getTime()) ? new Date() : d;
  }, [returnedAtInput]);

  const isReturnBeforeRent = returnDate.getTime() < rentedAtDate.getTime();

  const duration = useMemo(() => {
    const safeReturn = isReturnBeforeRent ? rentedAtDate : returnDate;
    return calculateRentalDuration(rentedAtDate, safeReturn, config.rental);
  }, [rentedAtDate, returnDate, isReturnBeforeRent, config.rental]);

  const isPaymentOnly = settlementMode === 'payment_only';
  const isCollectingReturn = showSettlementPanel && !isPaymentOnly;

  const itemCalculations = useMemo(() => {
    return bill.items.map((item) => {
      const qtyToReturn = isCollectingReturn
        ? Math.min(
            item.remainingQuantity,
            Math.max(0, returnQuantities[item._id] ?? 0),
          )
        : 0;
      const returningAmount = calculateLineAmount(
        duration.billedDays,
        qtyToReturn,
        item.dailyRate,
      );
      const remainingAfter = item.remainingQuantity - qtyToReturn;
      const stillOutAmount = calculateLineAmount(
        duration.billedDays,
        remainingAfter,
        item.dailyRate,
      );
      return {
        item,
        qtyToReturn,
        returningAmount,
        remainingAfter,
        stillOutAmount,
      };
    });
  }, [bill.items, returnQuantities, duration.billedDays, isCollectingReturn]);

  const currentReturnSubtotal = useMemo(
    () =>
      Number(
        itemCalculations
          .reduce((sum, entry) => sum + entry.returningAmount, 0)
          .toFixed(2),
      ),
    [itemCalculations],
  );

  const stillOutEstimatedAmount = useMemo(
    () =>
      Number(
        itemCalculations
          .reduce((sum, entry) => sum + entry.stillOutAmount, 0)
          .toFixed(2),
      ),
    [itemCalculations],
  );

  const totalReturningQtyNow = useMemo(
    () => itemCalculations.reduce((sum, entry) => sum + entry.qtyToReturn, 0),
    [itemCalculations],
  );

  const totalRemainingAfterNow = useMemo(
    () => itemCalculations.reduce((sum, entry) => sum + entry.remainingAfter, 0),
    [itemCalculations],
  );

  const projectedFinalizedTotal = Number(
    (bill.finalizedAmount + currentReturnSubtotal).toFixed(2),
  );
  const netPayableOnReturnedItems = Math.max(
    0,
    Number((projectedFinalizedTotal - bill.paidAmount).toFixed(2)),
  );
  const totalBillAmount = Number(
    (projectedFinalizedTotal + stillOutEstimatedAmount).toFixed(2),
  );
  const totalDueAmount = Math.max(
    0,
    Number((totalBillAmount - bill.paidAmount).toFixed(2)),
  );
  const maxPayable =
    totalRemainingAfterNow === 0 ? netPayableOnReturnedItems : totalDueAmount;

  const openItemsCalculations = useMemo(
    () =>
      itemCalculations.filter((entry) => entry.item.remainingQuantity > 0),
    [itemCalculations],
  );

  const rowPaymentAllocation = useMemo(() => {
    const returnPaid = bill.returnEvents.map(() => 0);
    const openPaid = openItemsCalculations.map(() => 0);
    const openAmounts = openItemsCalculations.map(
      ({ qtyToReturn, returningAmount, stillOutAmount }) =>
        qtyToReturn > 0 ? returningAmount + stillOutAmount : stillOutAmount,
    );

    let unallocatedPool = 0;

    for (const payment of bill.payments) {
      let remainingPayment = payment.amount;
      const paidTs = new Date(payment.paidAt).getTime();
      const linkedSet =
        payment.linkedReturnEventIds && payment.linkedReturnEventIds.length > 0
          ? new Set(payment.linkedReturnEventIds)
          : null;

      for (let i = 0; i < bill.returnEvents.length; i++) {
        if (remainingPayment <= 0) break;
        const ev = bill.returnEvents[i];
        const isMatch = linkedSet
          ? linkedSet.has(ev._id)
          : ev.paymentId
          ? ev.paymentId === payment._id
          : new Date(ev.returnedAt).getTime() === paidTs;
        if (isMatch) {
          const room = Math.max(0, ev.lineAmount - returnPaid[i]);
          const alloc = Math.min(room, remainingPayment);
          returnPaid[i] = Number((returnPaid[i] + alloc).toFixed(2));
          remainingPayment = Number((remainingPayment - alloc).toFixed(2));
        }
      }

      if (remainingPayment > 0) {
        unallocatedPool = Number((unallocatedPool + remainingPayment).toFixed(2));
      }
    }

    for (let i = 0; i < bill.returnEvents.length; i++) {
      if (unallocatedPool <= 0) break;
      const room = Math.max(0, bill.returnEvents[i].lineAmount - returnPaid[i]);
      const alloc = Math.min(room, unallocatedPool);
      returnPaid[i] = Number((returnPaid[i] + alloc).toFixed(2));
      unallocatedPool = Number((unallocatedPool - alloc).toFixed(2));
    }

    for (let i = 0; i < openAmounts.length; i++) {
      if (unallocatedPool <= 0) break;
      const room = Math.max(0, openAmounts[i] - openPaid[i]);
      const alloc = Math.min(room, unallocatedPool);
      openPaid[i] = Number((openPaid[i] + alloc).toFixed(2));
      unallocatedPool = Number((unallocatedPool - alloc).toFixed(2));
    }

    return { returnPaid, openPaid };
  }, [bill.returnEvents, bill.payments, openItemsCalculations]);

  const defaultCollectAmount = useMemo(() => {
    if (isPaymentOnly) {
      return netPayableOnReturnedItems > 0
        ? netPayableOnReturnedItems
        : totalDueAmount;
    }
    return netPayableOnReturnedItems;
  }, [isPaymentOnly, netPayableOnReturnedItems, totalDueAmount]);

  useEffect(() => {
    if (!hasEditedAmount) {
      setAmountCollectedInput(String(defaultCollectAmount));
    }
  }, [defaultCollectAmount, hasEditedAmount]);

  const parsedCollected = Number(amountCollectedInput || 0);
  const projectedBalanceAfterPayment = Math.max(
    0,
    Number(
      (projectedFinalizedTotal - (bill.paidAmount + parsedCollected)).toFixed(2),
    ),
  );

  const projectedStatusLabel = useMemo(() => {
    if (totalRemainingAfterNow > 0) {
      return {
        text: `OPEN (${totalRemainingAfterNow} tool unit(s) still rented out)`,
        tone: 'text-amber-700 bg-amber-50 border-amber-200',
      };
    }
    if (projectedBalanceAfterPayment <= 0.009) {
      return {
        text: 'CLOSED (All items returned & full bill amount collected)',
        tone: 'text-emerald-700 bg-emerald-50 border-emerald-200',
      };
    }
    return {
      text: `PARTIAL BILL (${formatCurrency(
        projectedBalanceAfterPayment,
        config.currencySymbol,
      )} balance remaining to be paid later)`,
      tone: 'text-rose-700 bg-rose-50 border-rose-200',
    };
  }, [
    totalRemainingAfterNow,
    projectedBalanceAfterPayment,
    config.currencySymbol,
  ]);

  const handleQtyChange = (itemId: string, nextQty: number, maxQty: number) => {
    const clamped = Math.max(0, Math.min(maxQty, Math.floor(nextQty)));
    setReturnQuantities((prev) => ({ ...prev, [itemId]: clamped }));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (isReturnBeforeRent) {
      setError('Return date & time cannot be earlier than rented date & time.');
      return;
    }

    if (Number.isNaN(parsedCollected) || parsedCollected < 0) {
      setError('Collected amount must be 0 or greater.');
      return;
    }

    if (parsedCollected > maxPayable + 0.01) {
      setError(
        `Collected amount (${formatCurrency(
          parsedCollected,
          config.currencySymbol,
        )}) cannot exceed maximum payable (${formatCurrency(
          maxPayable,
          config.currencySymbol,
        )}).`,
      );
      return;
    }

    const returnsPayload = itemCalculations
      .filter((entry) => entry.qtyToReturn > 0)
      .map((entry) => ({
        itemId: entry.item._id,
        quantity: entry.qtyToReturn,
      }));

    if (returnsPayload.length === 0 && parsedCollected <= 0) {
      setError('Select at least one tool to return or enter a payment amount.');
      return;
    }

    setSubmitting(true);
    try {
      let updated: Bill;
      if (isPaymentOnly || returnsPayload.length === 0) {
        updated = await api.addPayment(bill._id, {
          amount: parsedCollected,
          method: paymentMethod,
          paidAt: returnDate.toISOString(),
          note:
            paymentNote.trim() ||
            (bill.status === 'PARTIAL'
              ? 'Partial bill settlement'
              : 'Payment collected without tool return'),
        });
      } else {
        updated = await api.updateAndReturnBill(bill._id, {
          returnedAt: returnDate.toISOString(),
          returns: returnsPayload,
          amountCollected: parsedCollected,
          paymentMethod,
          paymentNote: paymentNote.trim(),
        });
      }
      onUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update bill');
    } finally {
      setSubmitting(false);
    }
  };

  const isClosed = bill.status === 'CLOSED';
  const hasUnreturnedItems = !isClosed && bill.summary.totalRemainingQty > 0;
  const cur = config.currencySymbol;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-6 overflow-y-auto">
      <div className="bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl max-w-5xl w-full sm:my-auto overflow-hidden border border-slate-200 h-[94dvh] sm:h-auto sm:max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 bg-slate-900 text-white shrink-0">
          <div className="flex flex-wrap items-center gap-2 sm:gap-3 min-w-0">
            <h2 className="text-base sm:text-lg font-bold tracking-tight truncate">
              {bill.billNo}
            </h2>
            <BillStatusBadge status={bill.status} returnStatus={bill.returnStatus} />
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1.5 rounded-lg cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="overflow-y-auto p-4 sm:p-6 space-y-4 sm:space-y-5">
          {error && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-medium">
              {error}
            </div>
          )}

          {/* Customer Details */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-slate-500 uppercase">
                Customer Details
              </p>
              <p className="text-base font-bold text-slate-900">
                {bill.customerName}
              </p>
              <p className="text-sm text-slate-600">{bill.customerAddress}</p>
            </div>
            <div className="sm:text-right space-y-1 text-sm">
              <p className="font-semibold text-slate-800">
                Mobile: {bill.mobileNumber}
              </p>
              <p className="text-xs text-slate-500">
                ID:{' '}
                <span className="font-medium text-slate-700">
                  {formatIdCardType(bill.idCardType)}
                </span>
                {bill.idCardNumber ? ` (${bill.idCardNumber})` : ''}
              </p>
            </div>
          </div>

          {/* Products Under This Bill Table */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3 mb-2.5">
              <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wide">
                Products Under This Bill
              </h3>
            </div>

            {/* Mobile Cards View */}
            <div className="md:hidden space-y-2.5">
              {bill.returnEvents.map((ev, evIdx) => {
                const rowPaid = rowPaymentAllocation.returnPaid[evIdx] ?? 0;
                const rowDue = Math.max(
                  0,
                  Number((ev.lineAmount - rowPaid).toFixed(2)),
                );
                return (
                  <div
                    key={ev._id}
                    className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-bold text-slate-900 text-sm">
                          {ev.toolName} × {ev.quantityReturned}
                        </p>
                        <p className="text-xs text-slate-500">
                          {formatCurrency(ev.dailyRate, cur)}/day • {ev.daysCharged}{' '}
                          {ev.daysCharged === 1 ? 'Day' : 'Days'}
                        </p>
                      </div>
                      <span className="text-[11px] px-2 py-0.5 rounded bg-emerald-100 text-emerald-700 font-semibold shrink-0">
                        Returned
                      </span>
                    </div>

                    <div className="text-[11px] text-slate-600 space-y-0.5">
                      <div>Taken: {formatDateTime(ev.rentedAt)}</div>
                      <div>Returned: {formatDateTime(ev.returnedAt)}</div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-center bg-slate-50 rounded-lg p-2 border border-slate-200">
                      <div>
                        <p className="text-[10px] text-slate-500 uppercase font-semibold">
                          Amount
                        </p>
                        <p className="text-xs font-bold text-slate-900">
                          {formatCurrency(ev.lineAmount, cur)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-emerald-700 uppercase font-semibold">
                          Paid
                        </p>
                        <p className="text-xs font-bold text-emerald-700">
                          {formatCurrency(rowPaid, cur)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-rose-600 uppercase font-semibold">
                          Due
                        </p>
                        <p
                          className={`text-xs font-bold ${
                            rowDue > 0 ? 'text-rose-600' : 'text-slate-400'
                          }`}
                        >
                          {formatCurrency(rowDue, cur)}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}

              {openItemsCalculations.map(
                ({ item, qtyToReturn, returningAmount, stillOutAmount }, openIdx) => {
                  const displayAmount =
                    qtyToReturn > 0
                      ? returningAmount + stillOutAmount
                      : stillOutAmount;
                  const rowPaid = rowPaymentAllocation.openPaid[openIdx] ?? 0;
                  const rowDue = Math.max(
                    0,
                    Number((displayAmount - rowPaid).toFixed(2)),
                  );
                  return (
                    <div
                      key={item._id}
                      className="p-3.5 rounded-xl border border-amber-200 bg-amber-50/40 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-bold text-slate-900 text-sm">
                            {item.toolName} × {item.remainingQuantity}
                          </p>
                          <p className="text-xs text-slate-600">
                            {formatCurrency(item.dailyRate, cur)}/day •{' '}
                            {duration.billedDays}{' '}
                            {duration.billedDays === 1 ? 'Day' : 'Days'}
                          </p>
                        </div>
                        <span className="text-[11px] px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-semibold shrink-0">
                          Out
                        </span>
                      </div>

                      <div className="text-[11px] text-slate-600 space-y-0.5">
                        <div>Taken: {formatDateTime(bill.rentedAt)}</div>
                        <div>Return: Not returned yet</div>
                      </div>

                      <div className="grid grid-cols-3 gap-2 text-center bg-white rounded-lg p-2 border border-slate-200">
                        <div>
                          <p className="text-[10px] text-slate-500 uppercase font-semibold">
                            Amount
                          </p>
                          <p className="text-xs font-bold text-slate-900">
                            {formatCurrency(displayAmount, cur)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] text-emerald-700 uppercase font-semibold">
                            Paid
                          </p>
                          <p className="text-xs font-bold text-emerald-700">
                            {formatCurrency(rowPaid, cur)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] text-rose-600 uppercase font-semibold">
                            Due
                          </p>
                          <p
                            className={`text-xs font-bold ${
                              rowDue > 0 ? 'text-rose-600' : 'text-slate-400'
                            }`}
                          >
                            {formatCurrency(rowDue, cur)}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                },
              )}
            </div>

            {/* Desktop Table View */}
            <div className="hidden md:block border border-slate-200 rounded-xl overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-100 text-slate-600 text-xs uppercase">
                  <tr>
                    <th className="px-4 py-2.5">Tool Name</th>
                    <th className="px-3 py-2.5">Taken Date & Time</th>
                    <th className="px-3 py-2.5">Returned Date & Time</th>
                    <th className="px-3 py-2.5 text-center">Total Days</th>
                    <th className="px-4 py-2.5 text-right">Amount</th>
                    <th className="px-4 py-2.5 text-right">Paid</th>
                    <th className="px-4 py-2.5 text-right">Balance Due</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {/* Finalized return events (shows exact return date/time & days for returned products) */}
                  {bill.returnEvents.map((ev, evIdx) => {
                    const rowPaid = rowPaymentAllocation.returnPaid[evIdx] ?? 0;
                    const rowDue = Math.max(
                      0,
                      Number((ev.lineAmount - rowPaid).toFixed(2)),
                    );
                    return (
                      <tr key={ev._id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">
                            {ev.toolName} × {ev.quantityReturned}
                          </div>
                          <div className="text-xs text-slate-500">
                            {formatCurrency(ev.dailyRate, cur)}/day
                            <span className="ml-2 text-[11px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 font-semibold">
                              Returned
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-3 text-xs text-slate-700 whitespace-nowrap">
                          {formatDateTime(ev.rentedAt)}
                        </td>
                        <td className="px-3 py-3 text-xs text-slate-700 whitespace-nowrap">
                          {formatDateTime(ev.returnedAt)}
                        </td>
                        <td className="px-3 py-3 text-center font-semibold text-slate-800 whitespace-nowrap">
                          {ev.daysCharged} {ev.daysCharged === 1 ? 'Day' : 'Days'}
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-slate-900 whitespace-nowrap">
                          {formatCurrency(ev.lineAmount, cur)}
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-emerald-700 whitespace-nowrap">
                          {formatCurrency(rowPaid, cur)}
                        </td>
                        <td
                          className={`px-4 py-3 text-right font-bold whitespace-nowrap ${
                            rowDue > 0 ? 'text-rose-600' : 'text-slate-400'
                          }`}
                        >
                          {formatCurrency(rowDue, cur)}
                        </td>
                      </tr>
                    );
                  })}

                  {/* Remaining unreturned items */}
                  {openItemsCalculations.map(
                    ({ item, qtyToReturn, returningAmount, stillOutAmount }, openIdx) => {
                      const displayAmount =
                        qtyToReturn > 0
                          ? returningAmount + stillOutAmount
                          : stillOutAmount;
                      const rowPaid = rowPaymentAllocation.openPaid[openIdx] ?? 0;
                      const rowDue = Math.max(
                        0,
                        Number((displayAmount - rowPaid).toFixed(2)),
                      );
                      return (
                        <tr key={item._id} className="bg-amber-50/30 hover:bg-amber-50/60">
                          <td className="px-4 py-3">
                            <div className="font-semibold text-slate-900">
                              {item.toolName} × {item.remainingQuantity}
                            </div>
                            <div className="text-xs text-slate-500">
                              {formatCurrency(item.dailyRate, cur)}/day
                              <span className="ml-2 text-[11px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-semibold">
                                Out
                              </span>
                            </div>
                          </td>
                          <td className="px-3 py-3 text-xs text-slate-700 whitespace-nowrap">
                            {formatDateTime(bill.rentedAt)}
                          </td>
                          <td className="px-3 py-3 text-xs text-slate-700 whitespace-nowrap">
                            <span className="text-slate-400">Not returned yet</span>
                          </td>
                          <td className="px-3 py-3 text-center font-semibold text-amber-900 whitespace-nowrap">
                            {duration.billedDays}{' '}
                            {duration.billedDays === 1 ? 'Day' : 'Days'}
                          </td>
                          <td className="px-4 py-3 text-right font-bold text-slate-900 whitespace-nowrap">
                            {formatCurrency(displayAmount, cur)}
                          </td>
                          <td className="px-4 py-3 text-right font-bold text-emerald-700 whitespace-nowrap">
                            {formatCurrency(rowPaid, cur)}
                          </td>
                          <td
                            className={`px-4 py-3 text-right font-bold whitespace-nowrap ${
                              rowDue > 0 ? 'text-rose-600' : 'text-slate-400'
                            }`}
                          >
                            {formatCurrency(rowDue, cur)}
                          </td>
                        </tr>
                      );
                    },
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Totals Summary Below Table */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-4 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-600 uppercase">
                Total Bill Amount
              </span>
              <span className="text-lg font-extrabold text-slate-900">
                {formatCurrency(totalBillAmount, cur)}
              </span>
            </div>

            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between">
              <span className="text-xs font-semibold text-emerald-800 uppercase">
                Paid Amount
              </span>
              <span className="text-lg font-extrabold text-emerald-800">
                {formatCurrency(bill.paidAmount, cur)}
              </span>
            </div>

            <div className="p-4 rounded-xl bg-slate-900 text-white flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-300 uppercase">
                Due Amount
              </span>
              <span className="text-xl font-extrabold text-amber-400">
                {formatCurrency(totalDueAmount, cur)}
              </span>
            </div>
          </div>

          {/* Payment & Tool Return History Below Totals */}
          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70">
            <p className="text-xs font-bold text-slate-700 uppercase mb-2.5 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" /> Payment &amp; Tool Return History
            </p>
            {bill.payments.length === 0 ? (
              <p className="text-xs text-slate-500">
                No payments or tool returns recorded yet.
              </p>
            ) : (
              <div
                className={`space-y-2 text-xs ${
                  editingPaymentId ? '' : 'max-h-64 overflow-y-auto'
                }`}
              >
                {bill.payments.map((p) => {
                  const linkedEvents = getLinkedReturnEvents(p);
                  return editingPaymentId === p._id ? (
                    <div
                      key={p._id}
                      className="bg-white p-3 rounded-xl border-2 border-amber-300 space-y-3"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-600 uppercase mb-1">
                            Mode
                          </label>
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditPayMethod('CASH')}
                              className={`py-2 px-2 rounded-lg border text-xs font-bold cursor-pointer ${
                                editPayMethod === 'CASH'
                                  ? 'bg-slate-900 text-white border-slate-900'
                                  : 'bg-white text-slate-700 border-slate-300'
                              }`}
                            >
                              Cash
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditPayMethod('UPI')}
                              className={`py-2 px-2 rounded-lg border text-xs font-bold cursor-pointer ${
                                editPayMethod === 'UPI'
                                  ? 'bg-slate-900 text-white border-slate-900'
                                  : 'bg-white text-slate-700 border-slate-300'
                              }`}
                            >
                              UPI
                            </button>
                          </div>
                        </div>

                        <div>
                          <div className="flex items-center justify-between gap-1 mb-1">
                            <label className="block text-[10px] font-semibold text-slate-600 uppercase">
                              Amount ({cur})
                            </label>
                            {editingPaymentMeta?.hasToolReturns &&
                              editingPaymentMeta.editReturnSubtotal > 0 &&
                              Math.abs(
                                editingPaymentMeta.editReturnSubtotal -
                                  Number(editPayAmount || 0),
                              ) > 0.01 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditPayAmount(
                                      String(
                                        editingPaymentMeta.editReturnSubtotal,
                                      ),
                                    )
                                  }
                                  className="text-[10px] font-bold text-amber-700 hover:underline cursor-pointer"
                                >
                                  Set{' '}
                                  {formatCurrency(
                                    editingPaymentMeta.editReturnSubtotal,
                                    cur,
                                  )}
                                </button>
                              )}
                          </div>
                          <input
                            type="number"
                            inputMode="decimal"
                            min={editingPaymentMeta?.hasToolReturns ? '0' : '0.01'}
                            step="0.01"
                            value={editPayAmount}
                            onChange={(e) => setEditPayAmount(e.target.value)}
                            className="w-full px-2.5 py-2 border border-slate-300 rounded-lg text-base sm:text-xs font-bold"
                          />
                        </div>

                        <div>
                          <label className="block text-[10px] font-semibold text-slate-600 uppercase mb-1">
                            Date &amp; Time
                          </label>
                          <input
                            type="datetime-local"
                            value={editPayDate}
                            onChange={(e) => setEditPayDate(e.target.value)}
                            className="w-full px-2.5 py-2 border border-slate-300 rounded-lg text-base sm:text-xs"
                          />
                        </div>
                      </div>

                      {editingPaymentMeta?.hasToolReturns && (
                        <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-[10px] font-bold text-slate-600 uppercase">
                              Tools Returned in This Payment (
                              {editingPaymentMeta.editDuration.billedDays}{' '}
                              {editingPaymentMeta.editDuration.billedDays === 1
                                ? 'Day'
                                : 'Days'}
                              )
                            </p>
                            <span className="text-[11px] font-extrabold text-slate-900">
                              Subtotal:{' '}
                              {formatCurrency(
                                editingPaymentMeta.editReturnSubtotal,
                                cur,
                              )}
                            </span>
                          </div>

                          <div className="space-y-1.5">
                            {editingPaymentMeta.editableItems.map(
                              ({
                                item,
                                currLinkedQty,
                                maxEditableQty,
                                qty,
                                lineAmount,
                              }) => (
                                <div
                                  key={item._id}
                                  className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2 rounded-lg border ${
                                    qty > 0
                                      ? 'border-amber-300 bg-amber-50/50'
                                      : 'border-slate-200 bg-white'
                                  }`}
                                >
                                  <label className="flex items-center gap-2 cursor-pointer min-w-0">
                                    <input
                                      type="checkbox"
                                      checked={qty > 0}
                                      onChange={(e) =>
                                        handleEditReturnQtyChange(
                                          item._id,
                                          e.target.checked
                                            ? currLinkedQty > 0
                                              ? currLinkedQty
                                              : maxEditableQty
                                            : 0,
                                          maxEditableQty,
                                        )
                                      }
                                      className="w-4 h-4 accent-amber-500 shrink-0 cursor-pointer"
                                    />
                                    <div className="min-w-0">
                                      <div className="font-bold text-slate-900 truncate">
                                        {item.toolName}
                                      </div>
                                      <div className="text-[10px] text-slate-500">
                                        {formatCurrency(item.dailyRate, cur)}/day •
                                        max {maxEditableQty}
                                      </div>
                                    </div>
                                  </label>

                                  <div className="flex items-center justify-between sm:justify-end gap-2.5 pl-6 sm:pl-0">
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleEditReturnQtyChange(
                                            item._id,
                                            qty - 1,
                                            maxEditableQty,
                                          )
                                        }
                                        className="w-7 h-7 rounded-md border border-slate-300 bg-white font-bold text-xs hover:bg-slate-100 cursor-pointer"
                                      >
                                        −
                                      </button>
                                      <input
                                        type="number"
                                        min={0}
                                        max={maxEditableQty}
                                        value={qty}
                                        onChange={(e) =>
                                          handleEditReturnQtyChange(
                                            item._id,
                                            Number(e.target.value),
                                            maxEditableQty,
                                          )
                                        }
                                        className="w-11 py-1 text-center border border-slate-300 bg-white rounded-md text-xs font-bold"
                                      />
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleEditReturnQtyChange(
                                            item._id,
                                            qty + 1,
                                            maxEditableQty,
                                          )
                                        }
                                        className="w-7 h-7 rounded-md border border-slate-300 bg-white font-bold text-xs hover:bg-slate-100 cursor-pointer"
                                      >
                                        +
                                      </button>
                                    </div>

                                    <div className="text-right min-w-[68px]">
                                      <div className="font-extrabold text-slate-900">
                                        {formatCurrency(lineAmount, cur)}
                                      </div>
                                      <div className="text-[10px] text-slate-500">
                                        {qty} ×{' '}
                                        {
                                          editingPaymentMeta.editDuration
                                            .billedDays
                                        }
                                        d
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              ),
                            )}
                          </div>

                          {editingPaymentMeta.totalEditReturnQty === 0 && (
                            <p className="text-[11px] font-medium text-amber-800">
                              {Number(editPayAmount || 0) > 0
                                ? 'All tools unchecked — saving will mark these tools as not returned yet and keep only the payment.'
                                : 'All tools unchecked and amount is 0 — enter an amount > 0, keep a tool checked, or click Delete.'}
                            </p>
                          )}
                        </div>
                      )}

                      <div>
                        <label className="block text-[10px] font-semibold text-slate-600 uppercase mb-1">
                          Note
                        </label>
                        <input
                          type="text"
                          value={editPayNote}
                          onChange={(e) => setEditPayNote(e.target.value)}
                          placeholder="Payment note"
                          className="w-full px-2.5 py-2 border border-slate-300 rounded-lg text-base sm:text-xs"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <button
                          type="button"
                          disabled={savingPaymentEdit}
                          onClick={() => handleDeletePayment(p)}
                          className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 font-semibold hover:bg-rose-100 disabled:opacity-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Delete
                        </button>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={savingPaymentEdit}
                            onClick={() => setEditingPaymentId(null)}
                            className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 font-semibold cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={savingPaymentEdit}
                            onClick={() => handleSavePaymentEdit(p._id)}
                            className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold disabled:opacity-50 cursor-pointer"
                          >
                            {savingPaymentEdit ? 'Saving...' : 'Save Changes'}
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div
                      key={p._id}
                      className="flex flex-wrap justify-between items-center gap-2 bg-white px-3 py-2 rounded-lg border border-slate-200"
                    >
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span
                          className={`font-bold px-2 py-0.5 rounded ${
                            p.amount === 0 && linkedEvents.length > 0
                              ? 'bg-amber-100 text-amber-900'
                              : 'bg-slate-100 text-slate-800'
                          }`}
                        >
                          {p.amount === 0 && linkedEvents.length > 0
                            ? 'RETURN'
                            : p.method}
                        </span>
                        <span className="text-slate-600">
                          {formatDateTime(p.paidAt)}
                        </span>
                        {p.note && (
                          <span className="text-slate-400 truncate">
                            — {p.note}
                          </span>
                        )}
                        {linkedEvents.length > 0 && (
                          <span className="inline-flex flex-wrap items-center gap-1">
                            {linkedEvents.map((ev) => (
                              <span
                                key={ev._id}
                                className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-semibold text-[11px]"
                              >
                                {ev.toolName} × {ev.quantityReturned}
                              </span>
                            ))}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`font-bold text-sm ${
                            p.amount === 0
                              ? 'text-slate-500'
                              : 'text-emerald-700'
                          }`}
                        >
                          {formatCurrency(p.amount, cur)}
                        </span>
                        <button
                          type="button"
                          onClick={() => startEditPayment(p)}
                          title="Edit record"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-300 text-slate-600 hover:bg-slate-100 hover:text-slate-900 font-semibold cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" /> Edit
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Close Bill / Settlement Section */}
          {!isClosed && (
            <div className="border-t border-slate-200 pt-4">
              {!showSettlementPanel ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-slate-600">
                    Choose an action to record a payment or collect returned tools.
                  </p>
                  <div className="w-full sm:w-auto grid grid-cols-2 sm:flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSettlementMode('payment_only');
                        setHasEditedAmount(false);
                        setShowSettlementPanel(true);
                      }}
                      className="px-3 sm:px-4 py-3 sm:py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 font-bold text-sm cursor-pointer"
                    >
                      Add Payment Only
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSettlementMode('return');
                        setHasEditedAmount(false);
                        setShowSettlementPanel(true);
                      }}
                      className="px-3 sm:px-5 py-3 sm:py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-sm shadow-sm cursor-pointer"
                    >
                      Collect Return
                    </button>
                  </div>
                </div>
              ) : (
                <div className="p-4 rounded-2xl bg-slate-50 border-2 border-amber-300 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="font-bold text-slate-900 text-sm uppercase tracking-wide">
                      {isPaymentOnly
                        ? 'Collect Payment Only (No Tool Return)'
                        : 'Collect Return & Payment'}
                    </h4>
                    <div className="flex items-center gap-2">
                      {hasUnreturnedItems && (
                        <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5 text-xs">
                          <button
                            type="button"
                            onClick={() => {
                              setSettlementMode('return');
                              setHasEditedAmount(false);
                            }}
                            className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                              !isPaymentOnly
                                ? 'bg-slate-900 text-white'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            Collect Return
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSettlementMode('payment_only');
                              setHasEditedAmount(false);
                            }}
                            className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                              isPaymentOnly
                                ? 'bg-slate-900 text-white'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            Payment Only
                          </button>
                        </div>
                      )}
                      {bill.status !== 'PARTIAL' && (
                        <button
                          type="button"
                          onClick={() => {
                            setSettlementMode('return');
                            setShowSettlementPanel(false);
                          }}
                          className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
                        >
                          Hide
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Date & Time + Return Quantities Selection inside Collect Return */}
                  <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center justify-between sm:justify-start gap-2 text-xs">
                        <span className="font-semibold text-slate-700 shrink-0">
                          {isPaymentOnly ? 'Payment Date & Time:' : 'Return Date & Time:'}
                        </span>
                        <input
                          type="datetime-local"
                          value={returnedAtInput}
                          onChange={(e) => setReturnedAtInput(e.target.value)}
                          className="flex-1 sm:flex-initial min-w-0 px-2.5 py-1.5 sm:py-1 text-base sm:text-xs font-medium border border-slate-300 bg-white rounded-lg focus:ring-2 focus:ring-amber-500 outline-none"
                        />
                      </div>

                      {!isPaymentOnly && hasUnreturnedItems && (
                        <div className="flex items-center gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() => {
                              const all: Record<string, number> = {};
                              bill.items.forEach((i) => {
                                all[i._id] = i.remainingQuantity;
                              });
                              setReturnQuantities(all);
                            }}
                            className="text-amber-700 hover:underline font-semibold cursor-pointer"
                          >
                            Select All
                          </button>
                          <span className="text-slate-300">|</span>
                          <button
                            type="button"
                            onClick={() => {
                              const none: Record<string, number> = {};
                              bill.items.forEach((i) => {
                                none[i._id] = 0;
                              });
                              setReturnQuantities(none);
                            }}
                            className="text-slate-600 hover:underline font-semibold cursor-pointer"
                          >
                            Clear
                          </button>
                        </div>
                      )}
                    </div>

                    {!isPaymentOnly && hasUnreturnedItems && (
                      <div className="space-y-2 pt-2 border-t border-slate-100">
                        <p className="text-[11px] font-bold text-slate-500 uppercase">
                          Select Tools &amp; Quantities Being Returned ({duration.billedDays}{' '}
                          {duration.billedDays === 1 ? 'Day' : 'Days'})
                        </p>
                        {openItemsCalculations.map(
                          ({ item, qtyToReturn, returningAmount }) => (
                            <div
                              key={item._id}
                              className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-2.5 rounded-xl border ${
                                qtyToReturn > 0
                                  ? 'border-amber-300 bg-amber-50/50'
                                  : 'border-slate-200 bg-slate-50/50'
                              }`}
                            >
                              <label className="flex items-center gap-2.5 cursor-pointer min-w-0">
                                <input
                                  type="checkbox"
                                  checked={qtyToReturn > 0}
                                  onChange={(e) =>
                                    handleQtyChange(
                                      item._id,
                                      e.target.checked ? item.remainingQuantity : 0,
                                      item.remainingQuantity,
                                    )
                                  }
                                  className="w-4 h-4 accent-amber-500 shrink-0 cursor-pointer"
                                />
                                <div className="min-w-0">
                                  <div className="text-sm font-bold text-slate-900 truncate">
                                    {item.toolName}
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    {formatCurrency(item.dailyRate, cur)}/day •{' '}
                                    {item.remainingQuantity} out
                                  </div>
                                </div>
                              </label>

                              <div className="flex items-center justify-between sm:justify-end gap-3 pl-6 sm:pl-0">
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleQtyChange(
                                        item._id,
                                        qtyToReturn - 1,
                                        item.remainingQuantity,
                                      )
                                    }
                                    className="w-8 h-8 rounded-lg border border-slate-300 bg-white font-bold text-sm hover:bg-slate-100 cursor-pointer"
                                  >
                                    −
                                  </button>
                                  <input
                                    type="number"
                                    min={0}
                                    max={item.remainingQuantity}
                                    value={qtyToReturn}
                                    onChange={(e) =>
                                      handleQtyChange(
                                        item._id,
                                        Number(e.target.value),
                                        item.remainingQuantity,
                                      )
                                    }
                                    className="w-12 py-1.5 text-center border border-slate-300 bg-white rounded-lg text-sm font-bold"
                                  />
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleQtyChange(
                                        item._id,
                                        qtyToReturn + 1,
                                        item.remainingQuantity,
                                      )
                                    }
                                    className="w-8 h-8 rounded-lg border border-slate-300 bg-white font-bold text-sm hover:bg-slate-100 cursor-pointer"
                                  >
                                    +
                                  </button>
                                </div>

                                <div className="text-right min-w-[76px]">
                                  <div className="text-sm font-extrabold text-slate-900">
                                    {formatCurrency(returningAmount, cur)}
                                  </div>
                                  <div className="text-[10px] text-slate-500">
                                    {qtyToReturn} × {duration.billedDays}d
                                  </div>
                                </div>
                              </div>
                            </div>
                          ),
                        )}

                        <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                          <span className="font-semibold text-slate-600">
                            Selected Tools Rent ({totalReturningQtyNow} unit
                            {totalReturningQtyNow === 1 ? '' : 's'}):
                          </span>
                          <span className="text-sm font-extrabold text-slate-900">
                            {formatCurrency(currentReturnSubtotal, cur)}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 uppercase mb-1.5">
                        Payment Mode *
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setPaymentMethod('CASH')}
                          className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border text-sm font-semibold cursor-pointer transition ${
                            paymentMethod === 'CASH'
                              ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                          }`}
                        >
                          <Banknote className="w-4 h-4" /> Cash
                        </button>
                        <button
                          type="button"
                          onClick={() => setPaymentMethod('UPI')}
                          className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border text-sm font-semibold cursor-pointer transition ${
                            paymentMethod === 'UPI'
                              ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                          }`}
                        >
                          <Smartphone className="w-4 h-4" /> UPI
                        </button>
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="block text-xs font-semibold text-slate-700 uppercase">
                          Amount Collected ({cur}) *
                        </label>
                        <div className="flex gap-2 text-[11px]">
                          <button
                            type="button"
                            onClick={() => {
                              setHasEditedAmount(true);
                              setAmountCollectedInput(
                                String(
                                  isPaymentOnly
                                    ? totalDueAmount
                                    : netPayableOnReturnedItems,
                                ),
                              );
                            }}
                            className="text-amber-700 font-semibold hover:underline cursor-pointer"
                          >
                            {isPaymentOnly ? 'Total Due' : 'Full Due'}
                          </button>
                          {!isPaymentOnly && (
                            <button
                              type="button"
                              onClick={() => {
                                setHasEditedAmount(true);
                                setAmountCollectedInput('0');
                              }}
                              className="text-slate-500 font-semibold hover:underline cursor-pointer"
                            >
                              ₹0 Later
                            </button>
                          )}
                        </div>
                      </div>
                      <input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        max={maxPayable}
                        step="0.01"
                        required
                        value={amountCollectedInput}
                        onChange={(e) => {
                          setHasEditedAmount(true);
                          setAmountCollectedInput(e.target.value);
                        }}
                        className="w-full px-3 py-2.5 bg-white border border-slate-300 rounded-xl text-base sm:text-sm font-bold text-slate-900 focus:ring-2 focus:ring-amber-500 outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 uppercase mb-1.5">
                        Payment Note
                      </label>
                      <input
                        type="text"
                        value={paymentNote}
                        onChange={(e) => setPaymentNote(e.target.value)}
                        placeholder="Optional (e.g., Paid later promise)"
                        className="w-full px-3 py-2.5 bg-white border border-slate-300 rounded-xl text-base sm:text-sm focus:ring-2 focus:ring-amber-500 outline-none"
                      />
                    </div>
                  </div>

                  <div
                    className={`p-3 rounded-xl border text-xs font-semibold ${projectedStatusLabel.tone}`}
                  >
                    Resulting Status: {projectedStatusLabel.text}
                  </div>

                  <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
                    <button
                      type="button"
                      onClick={onClose}
                      className="w-full sm:w-auto px-4 py-3 sm:py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full sm:w-auto px-5 py-3 sm:py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold shadow-sm disabled:opacity-50 cursor-pointer"
                    >
                      {submitting
                        ? 'Saving...'
                        : isPaymentOnly
                        ? 'Save Payment'
                        : totalRemainingAfterNow > 0
                        ? 'Confirm Partial Return & Payment'
                        : projectedBalanceAfterPayment <= 0.009
                        ? 'Confirm & Close Bill'
                        : 'Save as Partial Bill'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {isClosed && (
            <div className="flex justify-end pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={onClose}
                className="w-full sm:w-auto px-5 py-3 sm:py-2 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 cursor-pointer"
              >
                Done
              </button>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
