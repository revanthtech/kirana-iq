import { useEffect, useState, useCallback } from 'react';
import {
  X,
  AlertCircle,
  Info,
  Search,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
} from 'lucide-react';
import { fetchProducts } from '../../services/apiClient.js';

export default function LogStockoutModal({ open, onClose, onSubmit }) {
  const [form, setForm] = useState({
    productId: '',
    eventType: 'customer_request',
    requestedQty: '',
    fulfilledQty: '0',
    notes: '',
  });
  const [selectedProduct, setSelectedProduct] = useState(null);

  // Searchable paginated active product picker (avoids 100-item truncation)
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [productPage, setProductPage] = useState(1);
  const [productItems, setProductItems] = useState([]);
  const [productPagination, setProductPagination] = useState({
    page: 1,
    total: 0,
    totalPages: 1,
  });
  const [productsLoading, setProductsLoading] = useState(false);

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
    setSelectedProduct(null);
    setSearchTerm('');
    setDebouncedSearch('');
    setProductPage(1);
    setErrors({});
    setServerError('');
  }, [open]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchTerm.trim());
      setProductPage(1);
    }, 220);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  const loadProducts = useCallback(async () => {
    if (!open) return;
    setProductsLoading(true);
    try {
      const data = await fetchProducts({
        status: 'active',
        search: debouncedSearch,
        page: productPage,
        limit: 12,
      });
      setProductItems(data.items || []);
      setProductPagination(data.pagination || { page: 1, total: 0, totalPages: 1 });
    } catch {
      setProductItems([]);
    } finally {
      setProductsLoading(false);
    }
  }, [open, debouncedSearch, productPage]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  if (!open) return null;

  const isShelfEmpty = form.eventType === 'shelf_empty';
  const isPartial = form.eventType === 'partial_fulfillment';

  const handleSubmit = async (e) => {
    e.preventDefault();
    const nextErrors = {};
    if (!form.productId) nextErrors.productId = 'Select an active product.';
    const reqQty =
      isShelfEmpty || form.requestedQty.trim() === '' ? null : Number(form.requestedQty);
    const fulQty = isPartial ? Number(form.fulfilledQty || 0) : 0;

    if (!isShelfEmpty && reqQty !== null && (!Number.isFinite(reqQty) || reqQty <= 0)) {
      nextErrors.requestedQty = 'Must be greater than 0.';
    }
    if (!Number.isFinite(fulQty) || fulQty < 0) {
      nextErrors.fulfilledQty = 'Cannot be negative.';
    }
    if (isPartial && fulQty <= 0) {
      nextErrors.fulfilledQty = 'Must be greater than 0 for partial fulfillment.';
    }
    if (isPartial && reqQty !== null && fulQty >= reqQty) {
      nextErrors.fulfilledQty = 'Must be less than requested quantity.';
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
        className="w-full max-w-lg max-h-[92vh] overflow-y-auto bg-white rounded-2xl border border-slate-200 shadow-xl"
      >
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between sticky top-0 bg-white z-10">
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
              Missed demand is stored separately from actual <strong>sales</strong>. Unquantified
              shelf-empty observations are tracked separately and never inflate order quantities.
            </p>
          </div>

          {serverError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 flex items-start gap-2 text-xs text-rose-700">
              <AlertCircle className="h-4 w-4 flex-shrink-0 mt-0.5" />
              <span>{serverError}</span>
            </div>
          )}

          {/* Searchable Paginated Product Picker */}
          <div className="space-y-2">
            <label htmlFor="so-product-search" className="block text-xs font-medium text-slate-700">
              Active Product * ({productPagination.total} total)
            </label>

            {selectedProduct ? (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2">
                <div className="flex items-center gap-2 min-w-0">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 flex-shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">
                      {selectedProduct.name}
                    </p>
                    <p className="text-[11px] font-mono text-slate-500">
                      {selectedProduct.sku} • {selectedProduct.unit}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedProduct(null);
                    setForm((p) => ({ ...p, productId: '' }));
                  }}
                  className="text-xs font-medium text-emerald-700 hover:text-emerald-900 cursor-pointer flex-shrink-0"
                >
                  Change
                </button>
              </div>
            ) : (
              <div className="rounded-lg border border-slate-200 overflow-hidden">
                <div className="relative border-b border-slate-200">
                  <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    id="so-product-search"
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Search active products by name, SKU, or barcode..."
                    className="w-full pl-9 pr-3 py-2 text-sm focus:outline-none"
                  />
                </div>
                <div className="max-h-44 overflow-y-auto divide-y divide-slate-100">
                  {productsLoading ? (
                    <p className="px-3 py-4 text-xs text-slate-500 text-center">Searching...</p>
                  ) : productItems.length === 0 ? (
                    <p className="px-3 py-4 text-xs text-slate-500 text-center">
                      No matching active products found.
                    </p>
                  ) : (
                    productItems.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setSelectedProduct(p);
                          setForm((prev) => ({ ...prev, productId: p.id }));
                          setErrors((prev) => ({ ...prev, productId: undefined }));
                        }}
                        className="w-full text-left px-3 py-2 hover:bg-emerald-50/70 transition-colors cursor-pointer flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-slate-900 truncate">{p.name}</p>
                          <p className="text-[11px] font-mono text-slate-500">{p.sku}</p>
                        </div>
                        <span className="text-[11px] text-slate-400 flex-shrink-0">{p.unit}</span>
                      </button>
                    ))
                  )}
                </div>
                <div className="px-3 py-1.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-600">
                  <span>
                    Page {productPagination.page} of {productPagination.totalPages}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={productPagination.page <= 1}
                      onClick={() => setProductPage((p) => Math.max(1, p - 1))}
                      className="p-1 rounded border border-slate-200 bg-white disabled:opacity-40 cursor-pointer"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={productPagination.page >= productPagination.totalPages}
                      onClick={() => setProductPage((p) => p + 1)}
                      className="p-1 rounded border border-slate-200 bg-white disabled:opacity-40 cursor-pointer"
                    >
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            )}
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
                  requestedQty: nextType === 'shelf_empty' ? '' : p.requestedQty,
                  fulfilledQty: nextType === 'partial_fulfillment' ? p.fulfilledQty : '0',
                }));
                setErrors((p) => ({ ...p, requestedQty: undefined, fulfilledQty: undefined }));
              }}
              className={inputClass(errors.eventType)}
            >
              <option value="customer_request">Customer asked — unavailable</option>
              <option value="shelf_empty">Shelf observed empty (unquantified)</option>
              <option value="partial_fulfillment">Partially fulfilled request</option>
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="so-req" className="block text-xs font-medium text-slate-700 mb-1">
                Requested Qty {isShelfEmpty ? '(N/A)' : '(optional)'}
              </label>
              <input
                id="so-req"
                type="number"
                min="0.001"
                step="any"
                disabled={isShelfEmpty}
                value={form.requestedQty}
                onChange={(e) => setForm((p) => ({ ...p, requestedQty: e.target.value }))}
                placeholder={isShelfEmpty ? 'Not applicable' : 'e.g., 2'}
                className={`${inputClass(errors.requestedQty)} disabled:bg-slate-100`}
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
                disabled={!isPartial}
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
