import { useEffect, useState } from 'react';
import { X, Plus, Trash2, AlertCircle } from 'lucide-react';
import { formatPaiseToInr, parseRupeesToPaise } from '../../utils/currency.js';

function todayIso() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function emptyLine() {
  return {
    productId: '',
    batchCode: '',
    expiryDate: '',
    quantity: '1',
    unitCostRupees: '',
  };
}

export default function PurchaseFormModal({
  open,
  suppliers = [],
  products = [],
  prefill = null,
  onClose,
  onSubmit,
}) {
  const [supplierId, setSupplierId] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(todayIso());
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState([emptyLine()]);
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSupplierId(prefill?.supplierId || '');
    setInvoiceNumber('');
    setPurchaseDate(todayIso());
    setNotes(prefill?.notes || '');
    setLines(
      prefill?.productId
        ? [
            {
              productId: prefill.productId,
              batchCode: '',
              expiryDate: '',
              quantity: String(prefill.quantity || '1'),
              unitCostRupees: prefill.unitCostRupees || '',
            },
          ]
        : [emptyLine()]
    );
    setErrors({});
    setServerError('');
  }, [open, prefill]);

  if (!open) return null;

  const productMap = new Map(products.map((p) => [p.id, p]));

  const updateLine = (index, field, value) => {
    setLines((prev) =>
      prev.map((line, i) => (i === index ? { ...line, [field]: value } : line))
    );
    setErrors((prev) => {
      const next = { ...prev };
      delete next[`items.${index}.${field}`];
      delete next[`items.${index}.unitCostPaise`];
      return next;
    });
    setServerError('');
  };

  const addLine = () => {
    setLines((prev) => [...prev, emptyLine()]);
  };

  const removeLine = (index) => {
    setLines((prev) => (prev.length === 1 ? prev : prev.filter((_, i) => i !== index)));
  };

  const previewTotalPaise = lines.reduce((sum, line) => {
    const qty = Number(line.quantity);
    const costPaise = parseRupeesToPaise(line.unitCostRupees);
    if (!Number.isFinite(qty) || qty <= 0 || !Number.isInteger(costPaise)) return sum;
    return sum + Math.round(qty * costPaise);
  }, 0);

  const handleSubmit = async (event) => {
    event.preventDefault();
    const nextErrors = {};

    if (!supplierId) nextErrors.supplierId = 'Select an active supplier.';
    if (!purchaseDate) nextErrors.purchaseDate = 'Purchase date is required.';

    const preparedItems = lines.map((line, idx) => {
      const qty = Number(line.quantity);
      const unitCostPaise = parseRupeesToPaise(line.unitCostRupees);
      const product = productMap.get(line.productId);

      if (!line.productId) nextErrors[`items.${idx}.productId`] = 'Required';
      if (line.batchCode.trim().length < 2) nextErrors[`items.${idx}.batchCode`] = 'Min 2 chars';
      if (product?.isPerishable && !line.expiryDate) {
        nextErrors[`items.${idx}.expiryDate`] = 'Required for perishable';
      }
      if (!Number.isFinite(qty) || qty <= 0) nextErrors[`items.${idx}.quantity`] = 'Must be > 0';
      if (!Number.isInteger(unitCostPaise) || unitCostPaise < 0) {
        nextErrors[`items.${idx}.unitCostPaise`] = 'Valid cost required';
      }

      return {
        productId: line.productId,
        batchCode: line.batchCode.trim(),
        expiryDate: line.expiryDate || null,
        quantity: qty,
        unitCostPaise,
      };
    });

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    setServerError('');

    try {
      await onSubmit({
        supplierId,
        invoiceNumber: invoiceNumber.trim() || null,
        purchaseDate,
        notes: notes.trim() || null,
        items: preparedItems,
      });
      onClose();
    } catch (err) {
      if (err.details && typeof err.details === 'object') {
        setErrors(err.details);
      }
      setServerError(err.message || 'Could not record purchase.');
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
        aria-labelledby="purchase-modal-title"
        className="w-full max-w-4xl bg-white rounded-2xl border border-slate-200 shadow-xl max-h-[92vh] flex flex-col"
      >
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between flex-shrink-0">
          <div>
            <h2 id="purchase-modal-title" className="text-base font-semibold text-slate-900">
              Record Purchase Receipt
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Each line atomically creates a tracked batch and purchase_receipt stock movement.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="p-6 overflow-y-auto space-y-5">
          {serverError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 flex items-start gap-2 text-xs text-rose-700">
              <AlertCircle className="h-4 w-4 flex-shrink-0 mt-0.5" />
              <span>{serverError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="po-supplier" className="block text-xs font-medium text-slate-700 mb-1">
                Supplier *
              </label>
              <select
                id="po-supplier"
                value={supplierId}
                onChange={(e) => {
                  setSupplierId(e.target.value);
                  setErrors((p) => ({ ...p, supplierId: undefined }));
                }}
                className={inputClass(errors.supplierId)}
              >
                <option value="">Select active supplier...</option>
                {suppliers.map((sup) => (
                  <option key={sup.id} value={sup.id}>
                    {sup.name}
                  </option>
                ))}
              </select>
              {errors.supplierId && (
                <p className="text-xs text-rose-600 mt-1">{errors.supplierId}</p>
              )}
            </div>

            <div>
              <label htmlFor="po-invoice" className="block text-xs font-medium text-slate-700 mb-1">
                Invoice Number
              </label>
              <input
                id="po-invoice"
                type="text"
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                placeholder="e.g., INV-2026-104"
                className={inputClass(errors.invoiceNumber)}
              />
            </div>

            <div>
              <label htmlFor="po-date" className="block text-xs font-medium text-slate-700 mb-1">
                Purchase Date *
              </label>
              <input
                id="po-date"
                type="date"
                value={purchaseDate}
                onChange={(e) => {
                  setPurchaseDate(e.target.value);
                  setErrors((p) => ({ ...p, purchaseDate: undefined }));
                }}
                className={inputClass(errors.purchaseDate)}
              />
              {errors.purchaseDate && (
                <p className="text-xs text-rose-600 mt-1">{errors.purchaseDate}</p>
              )}
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Line Items ({lines.length})
              </h3>
              <button
                type="button"
                onClick={addLine}
                className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Add line item
              </button>
            </div>

            <div className="space-y-3">
              {lines.map((line, idx) => {
                const selectedProduct = productMap.get(line.productId);
                return (
                  <div
                    key={idx}
                    className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 grid grid-cols-1 md:grid-cols-12 gap-3 items-start"
                  >
                    <div className="md:col-span-4">
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Product *
                      </label>
                      <select
                        value={line.productId}
                        onChange={(e) => updateLine(idx, 'productId', e.target.value)}
                        className={inputClass(errors[`items.${idx}.productId`])}
                      >
                        <option value="">Select active product...</option>
                        {products.map((prod) => (
                          <option key={prod.id} value={prod.id}>
                            {prod.name} ({prod.sku})
                          </option>
                        ))}
                      </select>
                      {errors[`items.${idx}.productId`] && (
                        <p className="text-[11px] text-rose-600 mt-1">
                          {errors[`items.${idx}.productId`]}
                        </p>
                      )}
                    </div>

                    <div className="md:col-span-2">
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Batch Code *
                      </label>
                      <input
                        type="text"
                        value={line.batchCode}
                        onChange={(e) => updateLine(idx, 'batchCode', e.target.value)}
                        placeholder="LOT-01"
                        className={inputClass(errors[`items.${idx}.batchCode`])}
                      />
                      {errors[`items.${idx}.batchCode`] && (
                        <p className="text-[11px] text-rose-600 mt-1">
                          {errors[`items.${idx}.batchCode`]}
                        </p>
                      )}
                    </div>

                    <div className="md:col-span-2">
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Expiry {selectedProduct?.isPerishable ? '*' : '(opt.)'}
                      </label>
                      <input
                        type="date"
                        value={line.expiryDate}
                        onChange={(e) => updateLine(idx, 'expiryDate', e.target.value)}
                        className={inputClass(errors[`items.${idx}.expiryDate`])}
                      />
                      {errors[`items.${idx}.expiryDate`] && (
                        <p className="text-[11px] text-rose-600 mt-1">
                          {errors[`items.${idx}.expiryDate`]}
                        </p>
                      )}
                    </div>

                    <div className="md:col-span-2">
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Qty {selectedProduct ? `(${selectedProduct.unit})` : ''} *
                      </label>
                      <input
                        type="number"
                        min="0.001"
                        step="any"
                        value={line.quantity}
                        onChange={(e) => updateLine(idx, 'quantity', e.target.value)}
                        className={inputClass(errors[`items.${idx}.quantity`])}
                      />
                      {errors[`items.${idx}.quantity`] && (
                        <p className="text-[11px] text-rose-600 mt-1">
                          {errors[`items.${idx}.quantity`]}
                        </p>
                      )}
                    </div>

                    <div className="md:col-span-2 flex items-start gap-2">
                      <div className="flex-1 min-w-0">
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Unit Cost (₹) *
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={line.unitCostRupees}
                          onChange={(e) => updateLine(idx, 'unitCostRupees', e.target.value)}
                          placeholder="0.00"
                          className={inputClass(errors[`items.${idx}.unitCostPaise`])}
                        />
                        {errors[`items.${idx}.unitCostPaise`] && (
                          <p className="text-[11px] text-rose-600 mt-1">
                            {errors[`items.${idx}.unitCostPaise`]}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={lines.length === 1}
                        onClick={() => removeLine(idx)}
                        title="Remove line"
                        className="mt-6 p-2 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div>
            <label htmlFor="po-notes" className="block text-xs font-medium text-slate-700 mb-1">
              Notes
            </label>
            <input
              id="po-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Delivery condition, payment terms, remarks..."
              className={inputClass(errors.notes)}
            />
          </div>

          <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs text-slate-500">
                Estimated total (final total calculated authoritatively by server)
              </p>
              <p className="text-lg font-semibold text-slate-900">
                {formatPaiseToInr(previewTotalPaise)}
              </p>
            </div>
            <div className="flex items-center gap-2.5">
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
                {submitting ? 'Receiving...' : 'Receive Purchase'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
