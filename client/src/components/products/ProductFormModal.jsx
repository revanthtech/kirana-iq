import { useEffect, useState } from 'react';
import { X, AlertCircle } from 'lucide-react';
import { paiseToRupeeInput, parseRupeesToPaise } from '../../utils/currency.js';

const PRESET_CATEGORIES = [
  'Dairy',
  'Bakery',
  'Beverages',
  'Snacks',
  'Groceries',
  'Personal care',
  'Household essentials',
];

const UNITS = ['pcs', 'kg', 'g', 'L', 'ml', 'pack'];

export default function ProductFormModal({
  open,
  mode,
  initialProduct,
  suppliers = [],
  onClose,
  onSubmit,
}) {
  const [form, setForm] = useState({
    sku: '',
    barcode: '',
    name: '',
    brand: '',
    category: 'Groceries',
    unit: 'pcs',
    mrpRupees: '',
    sellingPriceRupees: '',
    reorderLevel: '5',
    isPerishable: false,
    defaultSupplierId: '',
  });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (mode === 'edit' && initialProduct) {
      setForm({
        sku: initialProduct.sku || '',
        barcode: initialProduct.barcode || '',
        name: initialProduct.name || '',
        brand: initialProduct.brand || '',
        category: initialProduct.category || 'Groceries',
        unit: initialProduct.unit || 'pcs',
        mrpRupees: paiseToRupeeInput(initialProduct.mrpPaise),
        sellingPriceRupees: paiseToRupeeInput(initialProduct.sellingPricePaise),
        reorderLevel: String(initialProduct.reorderLevel ?? 0),
        isPerishable: Boolean(initialProduct.isPerishable),
        defaultSupplierId: initialProduct.defaultSupplierId || '',
      });
    } else {
      setForm({
        sku: '',
        barcode: '',
        name: '',
        brand: '',
        category: 'Groceries',
        unit: 'pcs',
        mrpRupees: '',
        sellingPriceRupees: '',
        reorderLevel: '5',
        isPerishable: false,
        defaultSupplierId: '',
      });
    }
    setErrors({});
    setServerError('');
  }, [open, mode, initialProduct]);

  if (!open) return null;

  const handleChange = (event) => {
    const { name, value, type, checked } = event.target;
    setForm((prev) => ({ ...prev, [name]: type === 'checkbox' ? checked : value }));
    setErrors((prev) => ({ ...prev, [name]: undefined }));
    setServerError('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const mrpPaise = parseRupeesToPaise(form.mrpRupees);
    const sellingPricePaise = parseRupeesToPaise(form.sellingPriceRupees);
    const reorderLevel = Number(form.reorderLevel);

    const nextErrors = {};
    if (form.sku.trim().length < 2) nextErrors.sku = 'Enter a valid SKU (at least 2 chars).';
    if (form.name.trim().length < 2) nextErrors.name = 'Enter a product name.';
    if (form.category.trim().length < 2) nextErrors.category = 'Enter a category.';
    if (!Number.isInteger(mrpPaise) || mrpPaise < 0) nextErrors.mrpPaise = 'Enter a valid MRP.';
    if (!Number.isInteger(sellingPricePaise) || sellingPricePaise < 0) {
      nextErrors.sellingPricePaise = 'Enter a valid selling price.';
    } else if (Number.isInteger(mrpPaise) && sellingPricePaise > mrpPaise) {
      nextErrors.sellingPricePaise = 'Selling price cannot exceed MRP.';
    }
    if (!Number.isFinite(reorderLevel) || reorderLevel < 0) {
      nextErrors.reorderLevel = 'Reorder level must be 0 or higher.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    setServerError('');

    try {
      await onSubmit({
        sku: form.sku.trim().toUpperCase(),
        barcode: form.barcode.trim() || null,
        name: form.name.trim(),
        brand: form.brand.trim() || null,
        category: form.category.trim(),
        unit: form.unit,
        mrpPaise,
        sellingPricePaise,
        reorderLevel,
        isPerishable: form.isPerishable,
        defaultSupplierId: form.defaultSupplierId || null,
      });
      onClose();
    } catch (err) {
      if (err.details && typeof err.details === 'object') {
        setErrors(err.details);
      }
      setServerError(err.message || 'Could not save product.');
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
        aria-labelledby="product-modal-title"
        className="w-full max-w-2xl bg-white rounded-2xl border border-slate-200 shadow-xl max-h-[92vh] flex flex-col"
      >
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between flex-shrink-0">
          <div>
            <h2 id="product-modal-title" className="text-base font-semibold text-slate-900">
              {mode === 'edit' ? 'Edit Product' : 'Add New Product'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Stock counts and expiry dates are tracked separately on batches in later phases.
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

        <form onSubmit={handleSubmit} noValidate className="p-6 overflow-y-auto space-y-4">
          {serverError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 flex items-start gap-2 text-xs text-rose-700">
              <AlertCircle className="h-4 w-4 flex-shrink-0 mt-0.5" />
              <span>{serverError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="prod-name" className="block text-xs font-medium text-slate-700 mb-1">
                Product Name *
              </label>
              <input
                id="prod-name"
                name="name"
                type="text"
                value={form.name}
                onChange={handleChange}
                placeholder="e.g., Full Cream Milk 500ml"
                className={inputClass(errors.name)}
              />
              {errors.name && <p className="text-xs text-rose-600 mt-1">{errors.name}</p>}
            </div>

            <div>
              <label htmlFor="prod-brand" className="block text-xs font-medium text-slate-700 mb-1">
                Brand
              </label>
              <input
                id="prod-brand"
                name="brand"
                type="text"
                value={form.brand}
                onChange={handleChange}
                placeholder="e.g., Amul"
                className={inputClass(errors.brand)}
              />
            </div>

            <div>
              <label htmlFor="prod-sku" className="block text-xs font-medium text-slate-700 mb-1">
                SKU *
              </label>
              <input
                id="prod-sku"
                name="sku"
                type="text"
                value={form.sku}
                onChange={handleChange}
                placeholder="e.g., KIR-151"
                className={inputClass(errors.sku)}
              />
              {errors.sku && <p className="text-xs text-rose-600 mt-1">{errors.sku}</p>}
            </div>

            <div>
              <label htmlFor="prod-barcode" className="block text-xs font-medium text-slate-700 mb-1">
                Barcode (optional)
              </label>
              <input
                id="prod-barcode"
                name="barcode"
                type="text"
                value={form.barcode}
                onChange={handleChange}
                placeholder="Leave blank for loose goods"
                className={inputClass(errors.barcode)}
              />
              {errors.barcode && <p className="text-xs text-rose-600 mt-1">{errors.barcode}</p>}
            </div>

            <div>
              <label htmlFor="prod-category" className="block text-xs font-medium text-slate-700 mb-1">
                Category *
              </label>
              <input
                id="prod-category"
                name="category"
                list="kiranaiq-categories"
                value={form.category}
                onChange={handleChange}
                className={inputClass(errors.category)}
              />
              <datalist id="kiranaiq-categories">
                {PRESET_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat} />
                ))}
              </datalist>
              {errors.category && <p className="text-xs text-rose-600 mt-1">{errors.category}</p>}
            </div>

            <div>
              <label htmlFor="prod-unit" className="block text-xs font-medium text-slate-700 mb-1">
                Unit *
              </label>
              <select
                id="prod-unit"
                name="unit"
                value={form.unit}
                onChange={handleChange}
                className={inputClass(errors.unit)}
              >
                {UNITS.map((unit) => (
                  <option key={unit} value={unit}>
                    {unit}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="prod-mrp" className="block text-xs font-medium text-slate-700 mb-1">
                MRP (₹) *
              </label>
              <input
                id="prod-mrp"
                name="mrpRupees"
                type="number"
                min="0"
                step="0.01"
                value={form.mrpRupees}
                onChange={handleChange}
                placeholder="0.00"
                className={inputClass(errors.mrpPaise)}
              />
              {errors.mrpPaise && <p className="text-xs text-rose-600 mt-1">{errors.mrpPaise}</p>}
            </div>

            <div>
              <label htmlFor="prod-selling" className="block text-xs font-medium text-slate-700 mb-1">
                Selling Price (₹) *
              </label>
              <input
                id="prod-selling"
                name="sellingPriceRupees"
                type="number"
                min="0"
                step="0.01"
                value={form.sellingPriceRupees}
                onChange={handleChange}
                placeholder="0.00"
                className={inputClass(errors.sellingPricePaise)}
              />
              {errors.sellingPricePaise && (
                <p className="text-xs text-rose-600 mt-1">{errors.sellingPricePaise}</p>
              )}
            </div>

            <div>
              <label htmlFor="prod-reorder" className="block text-xs font-medium text-slate-700 mb-1">
                Reorder Level
              </label>
              <input
                id="prod-reorder"
                name="reorderLevel"
                type="number"
                min="0"
                step="any"
                value={form.reorderLevel}
                onChange={handleChange}
                className={inputClass(errors.reorderLevel)}
              />
              {errors.reorderLevel && (
                <p className="text-xs text-rose-600 mt-1">{errors.reorderLevel}</p>
              )}
            </div>

            <div>
              <label htmlFor="prod-supplier" className="block text-xs font-medium text-slate-700 mb-1">
                Default Supplier
              </label>
              <select
                id="prod-supplier"
                name="defaultSupplierId"
                value={form.defaultSupplierId}
                onChange={handleChange}
                className={inputClass(errors.defaultSupplierId)}
              >
                <option value="">None assigned</option>
                {suppliers.map((sup) => (
                  <option key={sup.id} value={sup.id}>
                    {sup.name}
                  </option>
                ))}
              </select>
              {errors.defaultSupplierId && (
                <p className="text-xs text-rose-600 mt-1">{errors.defaultSupplierId}</p>
              )}
            </div>
          </div>

          <label className="inline-flex items-center gap-2.5 text-sm text-slate-700 pt-1 cursor-pointer">
            <input
              type="checkbox"
              name="isPerishable"
              checked={form.isPerishable}
              onChange={handleChange}
              className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-600"
            />
            Perishable item (prioritize for expiry monitoring)
          </label>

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
              {submitting ? 'Saving...' : mode === 'edit' ? 'Save Changes' : 'Create Product'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
