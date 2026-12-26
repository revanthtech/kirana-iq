import { useEffect, useState } from 'react';
import { X, AlertCircle } from 'lucide-react';

export default function SupplierFormModal({ open, mode, initialSupplier, onClose, onSubmit }) {
  const [form, setForm] = useState({
    name: '',
    phone: '',
    email: '',
    leadTimeDays: '2',
    notes: '',
  });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (mode === 'edit' && initialSupplier) {
      setForm({
        name: initialSupplier.name || '',
        phone: initialSupplier.phone || '',
        email: initialSupplier.email || '',
        leadTimeDays: String(initialSupplier.leadTimeDays ?? 2),
        notes: initialSupplier.notes || '',
      });
    } else {
      setForm({
        name: '',
        phone: '',
        email: '',
        leadTimeDays: '2',
        notes: '',
      });
    }
    setErrors({});
    setServerError('');
  }, [open, mode, initialSupplier]);

  if (!open) return null;

  const handleChange = (event) => {
    const { name, value } = event.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    setErrors((prev) => ({ ...prev, [name]: undefined }));
    setServerError('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const leadTimeDays = Number(form.leadTimeDays);
    const nextErrors = {};
    if (form.name.trim().length < 2) nextErrors.name = 'Enter a supplier name.';
    if (!Number.isInteger(leadTimeDays) || leadTimeDays < 0 || leadTimeDays > 365) {
      nextErrors.leadTimeDays = 'Enter a whole number between 0 and 365.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    setServerError('');

    try {
      await onSubmit({
        name: form.name.trim(),
        phone: form.phone.trim() || null,
        email: form.email.trim() || null,
        leadTimeDays,
        notes: form.notes.trim() || null,
      });
      onClose();
    } catch (err) {
      if (err.details && typeof err.details === 'object') {
        setErrors(err.details);
      }
      setServerError(err.message || 'Could not save supplier.');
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
        aria-labelledby="supplier-modal-title"
        className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-xl"
      >
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <h2 id="supplier-modal-title" className="text-base font-semibold text-slate-900">
            {mode === 'edit' ? 'Edit Supplier' : 'Add New Supplier'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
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
            <label htmlFor="sup-name" className="block text-xs font-medium text-slate-700 mb-1">
              Supplier Name *
            </label>
            <input
              id="sup-name"
              name="name"
              type="text"
              value={form.name}
              onChange={handleChange}
              placeholder="e.g., Sahyadri Dairy Distributors"
              className={inputClass(errors.name)}
            />
            {errors.name && <p className="text-xs text-rose-600 mt-1">{errors.name}</p>}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="sup-phone" className="block text-xs font-medium text-slate-700 mb-1">
                Phone
              </label>
              <input
                id="sup-phone"
                name="phone"
                type="tel"
                value={form.phone}
                onChange={handleChange}
                placeholder="+91 98220 10001"
                className={inputClass(errors.phone)}
              />
              {errors.phone && <p className="text-xs text-rose-600 mt-1">{errors.phone}</p>}
            </div>

            <div>
              <label htmlFor="sup-lead" className="block text-xs font-medium text-slate-700 mb-1">
                Lead Time (days) *
              </label>
              <input
                id="sup-lead"
                name="leadTimeDays"
                type="number"
                min="0"
                max="365"
                value={form.leadTimeDays}
                onChange={handleChange}
                className={inputClass(errors.leadTimeDays)}
              />
              {errors.leadTimeDays && (
                <p className="text-xs text-rose-600 mt-1">{errors.leadTimeDays}</p>
              )}
            </div>
          </div>

          <div>
            <label htmlFor="sup-email" className="block text-xs font-medium text-slate-700 mb-1">
              Email
            </label>
            <input
              id="sup-email"
              name="email"
              type="email"
              value={form.email}
              onChange={handleChange}
              placeholder="orders@distributor.in"
              className={inputClass(errors.email)}
            />
            {errors.email && <p className="text-xs text-rose-600 mt-1">{errors.email}</p>}
          </div>

          <div>
            <label htmlFor="sup-notes" className="block text-xs font-medium text-slate-700 mb-1">
              Notes
            </label>
            <textarea
              id="sup-notes"
              name="notes"
              rows={3}
              value={form.notes}
              onChange={handleChange}
              placeholder="Delivery days, minimum order quantity, contact person..."
              className={inputClass(errors.notes)}
            />
            {errors.notes && <p className="text-xs text-rose-600 mt-1">{errors.notes}</p>}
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
              {submitting ? 'Saving...' : mode === 'edit' ? 'Save Changes' : 'Create Supplier'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
