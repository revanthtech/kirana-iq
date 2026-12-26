import { useEffect, useState } from 'react';
import { X, AlertCircle, Info } from 'lucide-react';

export default function LogStockoutModal({ open, products = [], onClose, onSubmit }) {
  const [form, setForm] = useState({
    productId: '',
    eventType: 'customer_request',
    requestedQty: '',
    fulfilledQty: '0',
    notes: '',
  });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm({
      productId: '',
      eventType: 'customer_request',
      requestedQty: '',
      fulfilledQty: '0',
      notes: '',
    });
    setErrors({});
    setServerError('');
  }, [open]);

  if (!open) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    const nextErrors = {};
    if (!form.productId) nextErrors.productId = 'Select a product.';
    const reqQty = form.requestedQty.trim() === '' ? null : Number(form.requestedQty);
    const fulQty = form.fulfilledQty.trim() === '' ? 0 : Number(form.fulfilledQty);

    if (reqQty !== null && (!Number.isFinite(reqQty) || reqQty <= 0)) {
      nextErrors.requestedQty = 'Must be greater than 0.';
    }
    if (!Number.isFinite(fulQty) || fulQty < 0) {
      nextErrors.fulfilledQty = 'Cannot be negative.';
    }
    if (form.eventType === 'partial_fulfillment' && fulQty <= 0) {
      nextErrors.fulfilledQty = 'Must be greater than 0 for partial fulfillment.';
    }
    if (reqQty !== null && fulQty > reqQty) {
      nextErrors.fulfilledQty = 'Cannot exceed requested quantity.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    setServerError('');
    try {
      await onSubmit({
        productId: form.productId,
        eventType: form.eventType,
        requestedQty: reqQty,
        fulfilledQty: fulQty,
        notes: form.notes.trim() || null,
      });
      onClose();
    } catch (err) {
      if (err.details && typeof err.details === 'object') setErrors(err.details);
      setServerError(err.message || 'Could not log stockout event.');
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
        className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-xl"
      >
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900">Log Missed Demand (Stockout)</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="p-6 space-y-4">
          <div className="rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-2.5 flex items-start gap-2 text-xs text-sky-800">
            <Info className="h-4 w-4 flex-shrink-0 mt-0.5 text-sky-600" />
            <p>
              Missed demand is stored separately from actual <strong>sales</strong> so your revenue
              reports remain accurate while reorder recommendations reflect lost demand.
            </p>
          </div>

          {serverError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 flex items-start gap-2 text-xs text-rose-700">
              <AlertCircle className="h-4 w-4 flex-shrink-0 mt-0.5" />
              <span>{serverError}</span>
            </div>
          )}

          <div>
            <label htmlFor="so-product" className="block text-xs font-medium text-slate-700 mb-1">
              Product *
            </label>
            <select
              id="so-product"
              value={form.productId}
              onChange={(e) => {
                setForm((p) => ({ ...p, productId: e.target.value }));
                setErrors((p) => ({ ...p, productId: undefined }));
              }}
              className={inputClass(errors.productId)}
            >
              <option value="">Select product...</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.sku})
                </option>
              ))}
            </select>
            {errors.productId && <p className="text-xs text-rose-600 mt-1">{errors.productId}</p>}
          </div>

          <div>
            <label htmlFor="so-type" className="block text-xs font-medium text-slate-700 mb-1">
              Observation Type *
            </label>
            <select
              id="so-type"
              value={form.eventType}
              onChange={(e) => {
                const nextType = e.target.value;
                setForm((p) => ({
                  ...p,
                  eventType: nextType,
                  fulfilledQty: nextType === 'partial_fulfillment' ? p.fulfilledQty : '0',
                }));
              }}
              className={inputClass(errors.eventType)}
            >
              <option value="customer_request">Customer asked — unavailable</option>
              <option value="shelf_empty">Shelf observed empty</option>
              <option value="partial_fulfillment">Partially fulfilled request</option>
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="so-req" className="block text-xs font-medium text-slate-700 mb-1">
                Requested Qty (optional)
              </label>
              <input
                id="so-req"
                type="number"
                min="0.001"
                step="any"
                value={form.requestedQty}
                onChange={(e) => setForm((p) => ({ ...p, requestedQty: e.target.value }))}
                placeholder="e.g., 2"
                className={inputClass(errors.requestedQty)}
              />
              {errors.requestedQty && (
                <p className="text-xs text-rose-600 mt-1">{errors.requestedQty}</p>
              )}
            </div>

            <div>
              <label htmlFor="so-ful" className="block text-xs font-medium text-slate-700 mb-1">
                Fulfilled Qty
              </label>
              <input
                id="so-ful"
                type="number"
                min="0"
                step="any"
                disabled={form.eventType !== 'partial_fulfillment'}
                value={form.fulfilledQty}
                onChange={(e) => setForm((p) => ({ ...p, fulfilledQty: e.target.value }))}
                className={`${inputClass(errors.fulfilledQty)} disabled:bg-slate-100`}
              />
              {errors.fulfilledQty && (
                <p className="text-xs text-rose-600 mt-1">{errors.fulfilledQty}</p>
              )}
            </div>
          </div>

          <div>
            <label htmlFor="so-notes" className="block text-xs font-medium text-slate-700 mb-1">
              Notes
            </label>
            <textarea
              id="so-notes"
              rows={2}
              value={form.notes}
              onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
              placeholder="Optional context (e.g., customer left or took substitute)"
              className={inputClass(errors.notes)}
            />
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
              {submitting ? 'Saving...' : 'Log Stockout'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
