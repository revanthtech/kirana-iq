import { useEffect, useState } from 'react';
import { X, AlertCircle } from 'lucide-react';
import { parseRupeesToPaise } from '../../utils/currency.js';

function todayIso() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export default function OpeningStockModal({ open, products = [], suppliers = [], onClose, onSubmit }) {
  const [form, setForm] = useState({
    productId: '',
    supplierId: '',
    batchCode: '',
    receivedDate: todayIso(),
    expiryDate: '',
    quantity: '',
    unitCostRupees: '',
    reason: 'Opening stock count',
  });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm({
      productId: '',
      supplierId: '',
      batchCode: '',
      receivedDate: todayIso(),
      expiryDate: '',
      quantity: '',
      unitCostRupees: '',
      reason: 'Opening stock count',
    });
    setErrors({});
    setServerError('');
  }, [open]);

  if (!open) return null;

  const selectedProduct = products.find((p) => p.id === form.productId);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    setErrors((prev) => ({ ...prev, [name]: undefined }));
    setServerError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const quantity = Number(form.quantity);
    const unitCostPaise = parseRupeesToPaise(form.unitCostRupees);

    const nextErrors = {};
    if (!form.productId) nextErrors.productId = 'Select an active product.';
    if (form.batchCode.trim().length < 2) nextErrors.batchCode = 'Enter a batch code.';
    if (selectedProduct?.isPerishable && !form.expiryDate) {
      nextErrors.expiryDate = 'Expiry date is required for perishable items.';
    }
    if (!Number.isFinite(quantity) || quantity <= 0) nextErrors.quantity = 'Enter a quantity > 0.';
    if (!Number.isInteger(unitCostPaise) || unitCostPaise < 0) {
      nextErrors.unitCostPaise = 'Enter a valid unit cost.';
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
        supplierId: form.supplierId || null,
        batchCode: form.batchCode.trim(),
        receivedDate: form.receivedDate,
        expiryDate: form.expiryDate || null,
        quantity,
        unitCostPaise,
        reason: form.reason.trim() || 'Opening stock entry',
      });
      onClose();
    } catch (err) {
      if (err.details && typeof err.details === 'object') setErrors(err.details);
      setServerError(err.message || 'Could not record opening stock.');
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
        className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-xl max-h-[92vh] flex flex-col"
      >
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Record Opening Stock</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Creates a new batch and auditable opening_stock movement.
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

        <form onSubmit={handleSubmit} noValidate className="p-6 overflow-y-auto space-y-4">
          {serverError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 flex items-start gap-2 text-xs text-rose-700">
              <AlertCircle className="h-4 w-4 flex-shrink-0 mt-0.5" />
              <span>{serverError}</span>
            </div>
          )}

          <div>
            <label htmlFor="op-product" className="block text-xs font-medium text-slate-700 mb-1">
              Product *
            </label>
            <select
              id="op-product"
              name="productId"
              value={form.productId}
              onChange={handleChange}
              className={inputClass(errors.productId)}
            >
              <option value="">Select active product...</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.sku})
                </option>
              ))}
            </select>
            {errors.productId && <p className="text-xs text-rose-600 mt-1">{errors.productId}</p>}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="op-batch" className="block text-xs font-medium text-slate-700 mb-1">
                Batch Code *
              </label>
              <input
                id="op-batch"
                name="batchCode"
                type="text"
                value={form.batchCode}
                onChange={handleChange}
                placeholder="OPEN-001"
                className={inputClass(errors.batchCode)}
              />
              {errors.batchCode && <p className="text-xs text-rose-600 mt-1">{errors.batchCode}</p>}
            </div>

            <div>
              <label htmlFor="op-supplier" className="block text-xs font-medium text-slate-700 mb-1">
                Supplier (optional)
              </label>
              <select
                id="op-supplier"
                name="supplierId"
                value={form.supplierId}
                onChange={handleChange}
                className={inputClass(errors.supplierId)}
              >
                <option value="">None</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="op-received" className="block text-xs font-medium text-slate-700 mb-1">
                Received Date *
              </label>
              <input
                id="op-received"
                name="receivedDate"
                type="date"
                value={form.receivedDate}
                onChange={handleChange}
                className={inputClass(errors.receivedDate)}
              />
            </div>

            <div>
              <label htmlFor="op-expiry" className="block text-xs font-medium text-slate-700 mb-1">
                Expiry Date {selectedProduct?.isPerishable ? '*' : '(optional)'}
              </label>
              <input
                id="op-expiry"
                name="expiryDate"
                type="date"
                value={form.expiryDate}
                onChange={handleChange}
                className={inputClass(errors.expiryDate)}
              />
              {errors.expiryDate && (
                <p className="text-xs text-rose-600 mt-1">{errors.expiryDate}</p>
              )}
            </div>

            <div>
              <label htmlFor="op-qty" className="block text-xs font-medium text-slate-700 mb-1">
                Quantity {selectedProduct ? `(${selectedProduct.unit})` : ''} *
              </label>
              <input
                id="op-qty"
                name="quantity"
                type="number"
                min="0.001"
                step="any"
                value={form.quantity}
                onChange={handleChange}
                placeholder="0"
                className={inputClass(errors.quantity)}
              />
              {errors.quantity && <p className="text-xs text-rose-600 mt-1">{errors.quantity}</p>}
            </div>

            <div>
              <label htmlFor="op-cost" className="block text-xs font-medium text-slate-700 mb-1">
                Unit Cost (₹) *
              </label>
              <input
                id="op-cost"
                name="unitCostRupees"
                type="number"
                min="0"
                step="0.01"
                value={form.unitCostRupees}
                onChange={handleChange}
                placeholder="0.00"
                className={inputClass(errors.unitCostPaise)}
              />
              {errors.unitCostPaise && (
                <p className="text-xs text-rose-600 mt-1">{errors.unitCostPaise}</p>
              )}
            </div>
          </div>

          <div>
            <label htmlFor="op-reason" className="block text-xs font-medium text-slate-700 mb-1">
              Reason / Note
            </label>
            <input
              id="op-reason"
              name="reason"
              type="text"
              value={form.reason}
              onChange={handleChange}
              className={inputClass(errors.reason)}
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
              {submitting ? 'Saving...' : 'Add Opening Stock'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
