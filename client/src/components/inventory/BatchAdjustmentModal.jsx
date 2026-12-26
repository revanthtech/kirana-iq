import { useEffect, useState } from 'react';
import { X, AlertCircle } from 'lucide-react';

export default function BatchAdjustmentModal({ open, batch, onClose, onSubmit }) {
  const [movementType, setMovementType] = useState('damage_writeoff');
  const [amount, setAmount] = useState('');
  const [direction, setDirection] = useState('deduct');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setMovementType('damage_writeoff');
    setDirection('deduct');
    setAmount('');
    setReason('');
    setErrors({});
    setServerError('');
  }, [open, batch]);

  if (!open || !batch) return null;

  const isWriteOff = movementType === 'expiry_writeoff' || movementType === 'damage_writeoff';

  const handleSubmit = async (e) => {
    e.preventDefault();
    const numAmount = Number(amount);
    const nextErrors = {};

    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      nextErrors.quantityDelta = 'Enter a quantity greater than 0.';
    }
    if (reason.trim().length < 3) {
      nextErrors.reason = 'Provide a clear reason (at least 3 characters).';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    const signedDelta = isWriteOff || direction === 'deduct' ? -numAmount : numAmount;

    setSubmitting(true);
    setServerError('');

    try {
      await onSubmit(batch.id, {
        movementType,
        quantityDelta: signedDelta,
        reason: reason.trim(),
      });
      onClose();
    } catch (err) {
      if (err.details && typeof err.details === 'object') setErrors(err.details);
      setServerError(err.message || 'Adjustment failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const inputClass = (hasError) =>
    `w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 transition-colors ${
      hasError
        ? 'border-rose-300 focus:border-rose-500 focus:ring-rose-500/20'
        : 'border-slate-300 focus:border-emerald-600 focus:ring-emerald-600/20'
    }`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-[1px]">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-xl"
      >
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Adjust / Write Off Batch</h2>
            <p className="text-xs text-slate-500 mt-0.5 font-mono">
              {batch.batchCode} • Remaining: {batch.remainingQty} / {batch.initialQty}{' '}
              {batch.productUnit}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="p-6 space-y-4">
          {serverError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 flex items-start gap-2 text-xs text-rose-700">
              <AlertCircle className="h-4 w-4 flex-shrink-0 mt-0.5" />
              <span>{serverError}</span>
            </div>
          )}

          <div>
            <label htmlFor="adj-type" className="block text-xs font-medium text-slate-700 mb-1">
              Adjustment Type *
            </label>
            <select
              id="adj-type"
              value={movementType}
              onChange={(e) => {
                setMovementType(e.target.value);
                if (e.target.value !== 'manual_adjustment') setDirection('deduct');
                setErrors({});
              }}
              className={inputClass(errors.movementType)}
            >
              <option value="damage_writeoff">Damage Write-off (deduct)</option>
              <option value="expiry_writeoff">Expiry Write-off (deduct)</option>
              <option value="manual_adjustment">Manual Adjustment (recount)</option>
            </select>
          </div>

          {!isWriteOff && (
            <div className="flex gap-2">
              {['deduct', 'add'].map((dir) => (
                <button
                  key={dir}
                  type="button"
                  onClick={() => setDirection(dir)}
                  className={`flex-1 py-1.5 rounded-lg border text-xs font-medium capitalize cursor-pointer ${
                    direction === dir
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                      : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  {dir === 'deduct' ? 'Subtract (-)' : 'Add (+ up to initial)'}
                </button>
              ))}
            </div>
          )}

          <div>
            <label htmlFor="adj-qty" className="block text-xs font-medium text-slate-700 mb-1">
              Quantity ({batch.productUnit}) *
            </label>
            <input
              id="adj-qty"
              type="number"
              min="0.001"
              step="any"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                setErrors((p) => ({ ...p, quantityDelta: undefined }));
              }}
              placeholder="e.g., 2 or 0.5"
              className={inputClass(errors.quantityDelta)}
            />
            {errors.quantityDelta && (
              <p className="text-xs text-rose-600 mt-1">{errors.quantityDelta}</p>
            )}
          </div>

          <div>
            <label htmlFor="adj-reason" className="block text-xs font-medium text-slate-700 mb-1">
              Mandatory Reason *
            </label>
            <textarea
              id="adj-reason"
              rows={3}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                setErrors((p) => ({ ...p, reason: undefined }));
              }}
              placeholder="Explain why stock is being adjusted or written off..."
              className={inputClass(errors.reason)}
            />
            {errors.reason && <p className="text-xs text-rose-600 mt-1">{errors.reason}</p>}
          </div>

          <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
            >
              {submitting ? 'Applying...' : 'Apply Adjustment'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
