import { useEffect, useState } from 'react';
import { X, Tag, AlertTriangle, Info, AlertCircle } from 'lucide-react';
import { formatPaiseToInr, parseRupeesToPaise } from '../../utils/currency.js';

/**
 * Explicitly distinguishes:
 * 1. Applying a real clearance discount (updates live products.selling_price_paise
 *    across Products, POS, Expiry Intelligence, and future Sales Analytics).
 * 2. Recording an offline/manual discount without altering the catalog price.
 * Also lets the user decide whether to resolve or keep the alert acknowledged.
 */
export default function ApplyDiscountModal({ open, alert, onClose, onConfirm }) {
  const snap = alert?.metricsSnapshot || {};
  const currentPricePaise = Number(snap.sellingPricePaise || 0);
  const mrpPaise = Number(snap.mrpPaise || currentPricePaise);
  const costFloorPaise =
    typeof snap.unitCostPaise === 'number' ? Number(snap.unitCostPaise) : null;
  const maxSafePct = Number(snap.maxDiscountPctWithoutLoss || 0);

  const [mode, setMode] = useState('apply'); // 'apply' | 'record_only'
  const [inputMode, setInputMode] = useState('percent'); // 'percent' | 'price'
  const [discountPercent, setDiscountPercent] = useState('');
  const [newPriceRupees, setNewPriceRupees] = useState('');
  const [allowBelowCost, setAllowBelowCost] = useState(false);
  const [resolveAlert, setResolveAlert] = useState(true);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open || !alert) return;
    setMode('apply');
    setInputMode('percent');
    const suggestedPct = maxSafePct > 0 ? String(maxSafePct) : '';
    setDiscountPercent(suggestedPct);
    setNewPriceRupees(
      maxSafePct > 0 && currentPricePaise > 0
        ? (Math.round((currentPricePaise * (100 - maxSafePct)) / 100) / 100).toFixed(2)
        : ''
    );
    setAllowBelowCost(false);
    setResolveAlert(false); // Default: keep acknowledged while clearing expiring batch
    setNotes('');
    setError('');
  }, [open, alert, maxSafePct, currentPricePaise]);

  if (!open || !alert) return null;

  const computedNewPricePaise =
    inputMode === 'percent'
      ? discountPercent.trim() !== '' && Number.isFinite(Number(discountPercent))
        ? Math.round((currentPricePaise * (100 - Number(discountPercent))) / 100)
        : null
      : newPriceRupees.trim() !== ''
      ? parseRupeesToPaise(newPriceRupees)
      : null;

  const isBelowCost =
    mode === 'apply' &&
    costFloorPaise !== null &&
    computedNewPricePaise !== null &&
    Number.isInteger(computedNewPricePaise) &&
    computedNewPricePaise < costFloorPaise;

  const effectivePct =
    computedNewPricePaise !== null && currentPricePaise > 0
      ? Math.round(((currentPricePaise - computedNewPricePaise) / currentPricePaise) * 1000) / 10
      : null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (mode === 'record_only') {
      setSubmitting(true);
      try {
        await onConfirm(alert.id, {
          actionType: 'marked_discount',
          applyDiscount: false,
          resolveAlert,
          notes: notes.trim() || undefined,
        });
        onClose();
      } catch (err) {
        setError(err.message || 'Could not record discount action.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (computedNewPricePaise === null || !Number.isInteger(computedNewPricePaise)) {
      setError('Enter a valid discount percentage or new selling price.');
      return;
    }
    if (computedNewPricePaise >= currentPricePaise) {
      setError(
        `New price (${formatPaiseToInr(computedNewPricePaise)}) must be lower than current price (${formatPaiseToInr(currentPricePaise)}).`
      );
      return;
    }
    if (mrpPaise > 0 && computedNewPricePaise > mrpPaise) {
      setError(`New price cannot exceed MRP (${formatPaiseToInr(mrpPaise)}).`);
      return;
    }
    if (isBelowCost && !allowBelowCost) {
      setError('Please confirm below-cost clearance to price below purchase cost floor.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        actionType: 'marked_discount',
        applyDiscount: true,
        allowBelowCost,
        resolveAlert,
        notes: notes.trim() || undefined,
      };
      if (inputMode === 'percent') {
        payload.discountPercent = Number(discountPercent);
      } else {
        payload.discountedPricePaise = computedNewPricePaise;
      }
      await onConfirm(alert.id, payload);
      onClose();
    } catch (err) {
      setError(err.message || 'Could not apply clearance discount.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-[1px]">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-lg max-h-[92vh] overflow-y-auto bg-white rounded-2xl border border-slate-200 shadow-xl"
      >
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between sticky top-0 bg-white z-10">
          <div className="flex items-center gap-2">
            <Tag className="h-4.5 w-4.5 text-emerald-600" />
            <h2 className="text-base font-semibold text-slate-900">Clearance Discount Action</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs space-y-1">
            <p className="font-semibold text-slate-900">
              {alert.productName} {alert.batchCode ? `• Batch ${alert.batchCode}` : ''}
            </p>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-slate-600">
              <span>Current price: <strong>{formatPaiseToInr(currentPricePaise)}</strong></span>
              <span>MRP: <strong>{formatPaiseToInr(mrpPaise)}</strong></span>
              {costFloorPaise !== null && (
                <span>Cost floor: <strong>{formatPaiseToInr(costFloorPaise)}</strong></span>
              )}
              {maxSafePct > 0 && (
                <span className="text-emerald-700">
                  Max loss-free: <strong>{maxSafePct}%</strong>
                </span>
              )}
            </div>
          </div>

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 flex items-start gap-2 text-xs text-rose-700">
              <AlertCircle className="h-4 w-4 flex-shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Mode Selection */}
          <div className="space-y-2">
            <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 p-3 cursor-pointer hover:bg-slate-50">
              <input
                type="radio"
                name="discount-mode"
                checked={mode === 'apply'}
                onChange={() => {
                  setMode('apply');
                  setResolveAlert(false);
                }}
                className="mt-0.5"
              />
              <div className="text-xs">
                <p className="font-semibold text-slate-900">
                  Apply clearance price in KiranaIQ (Recommended)
                </p>
                <p className="text-slate-500 mt-0.5">
                  Updates live catalog selling price immediately across <strong>Products</strong>,{' '}
                  <strong>POS</strong>, <strong>Expiry Intelligence</strong>, and future{' '}
                  <strong>Sales Analytics</strong>.
                </p>
              </div>
            </label>

            <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 p-3 cursor-pointer hover:bg-slate-50">
              <input
                type="radio"
                name="discount-mode"
                checked={mode === 'record_only'}
                onChange={() => {
                  setMode('record_only');
                  setResolveAlert(true);
                }}
                className="mt-0.5"
              />
              <div className="text-xs">
                <p className="font-semibold text-slate-900">
                  Record offline discount only (No price change)
                </p>
                <p className="text-slate-500 mt-0.5">
                  Logs an audit record only; keeps the catalog selling price at{' '}
                  <strong>{formatPaiseToInr(currentPricePaise)}</strong>.
                </p>
              </div>
            </label>
          </div>

          {mode === 'apply' && (
            <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setInputMode('percent')}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
                    inputMode === 'percent'
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  By Discount %
                </button>
                <button
                  type="button"
                  onClick={() => setInputMode('price')}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
                    inputMode === 'price'
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  By New Price (₹)
                </button>
              </div>

              {inputMode === 'percent' ? (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Discount Percentage (%)
                  </label>
                  <input
                    type="number"
                    min="0.1"
                    max="90"
                    step="any"
                    value={discountPercent}
                    onChange={(e) => setDiscountPercent(e.target.value)}
                    placeholder="e.g. 15"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    New Selling Price (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={newPriceRupees}
                    onChange={(e) => setNewPriceRupees(e.target.value)}
                    placeholder="e.g. 25.50"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  />
                </div>
              )}

              {computedNewPricePaise !== null && Number.isInteger(computedNewPricePaise) && (
                <div className="rounded-lg bg-white border border-slate-200 px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Price preview: <strong>{formatPaiseToInr(currentPricePaise)}</strong> →{' '}
                    <strong className="text-emerald-700">
                      {formatPaiseToInr(computedNewPricePaise)}
                    </strong>{' '}
                    ({effectivePct}% off)
                  </span>
                  {costFloorPaise !== null && (
                    <span className={isBelowCost ? 'text-rose-700 font-semibold' : 'text-slate-600'}>
                      Margin/unit: {formatPaiseToInr(computedNewPricePaise - costFloorPaise)}
                    </span>
                  )}
                </div>
              )}

              {isBelowCost && (
                <label className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowBelowCost}
                    onChange={(e) => setAllowBelowCost(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>
                    <AlertTriangle className="h-3.5 w-3.5 inline mr-1" />
                    This price is <strong>below purchase cost floor</strong> (
                    {formatPaiseToInr(costFloorPaise)}). Confirm intentional below-cost clearance.
                  </span>
                </label>
              )}
            </div>
          )}

          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={resolveAlert}
              onChange={(e) => setResolveAlert(e.target.checked)}
            />
            Mark this alert as <strong>Resolved</strong> now (uncheck to keep{' '}
            <strong>Acknowledged</strong> while stock clears)
          </label>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Optional Audit Note
            </label>
            <textarea
              rows={2}
              maxLength={350}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Placed yellow clearance sticker on front shelf"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
            />
          </div>

          <div className="rounded-lg bg-sky-50 border border-sky-200 px-3 py-2 flex items-start gap-2 text-[11px] text-sky-900">
            <Info className="h-3.5 w-3.5 text-sky-600 flex-shrink-0 mt-0.5" />
            <span>
              Historical bills remain unchanged. Cost-floor comparison uses batch purchase cost
              only (excludes overhead/handling).
            </span>
          </div>

          <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
            >
              {submitting
                ? 'Saving...'
                : mode === 'apply'
                ? 'Apply Clearance Discount'
                : 'Record Offline Discount'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
