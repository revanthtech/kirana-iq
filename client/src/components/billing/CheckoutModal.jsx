import { useEffect, useState } from 'react';
import { X, Banknote, Smartphone, CreditCard, AlertCircle } from 'lucide-react';
import { formatPaiseToInr, parseRupeesToPaise } from '../../utils/currency.js';

const PAYMENT_OPTIONS = [
  { value: 'upi', label: 'UPI', icon: Smartphone },
  { value: 'cash', label: 'Cash', icon: Banknote },
  { value: 'card', label: 'Card', icon: CreditCard },
];

export default function CheckoutModal({
  open,
  totalPaise,
  discountPaise,
  onClose,
  onConfirm,
}) {
  const [paymentMethod, setPaymentMethod] = useState('upi');
  const [cashTendered, setCashTendered] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setPaymentMethod('upi');
    setCashTendered('');
    setError('');
  }, [open]);

  if (!open) return null;

  const tenderedPaise = cashTendered.trim() === '' ? null : parseRupeesToPaise(cashTendered);
  const changePaise =
    paymentMethod === 'cash' && Number.isInteger(tenderedPaise) && tenderedPaise >= totalPaise
      ? tenderedPaise - totalPaise
      : null;

  const handleConfirm = async () => {
    if (
      paymentMethod === 'cash' &&
      tenderedPaise !== null &&
      (!Number.isInteger(tenderedPaise) || tenderedPaise < totalPaise)
    ) {
      setError('Cash received is less than the bill total.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      await onConfirm({ paymentMethod, discountPaise });
    } catch (err) {
      setError(err.message || 'Checkout failed. Please review your cart.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-[1px]">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-xl"
      >
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900">Complete Payment</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-center">
            <p className="text-xs uppercase tracking-wider font-medium text-slate-500">
              Amount Payable (estimated)
            </p>
            <p className="text-3xl font-bold text-slate-900 mt-1">
              {formatPaiseToInr(totalPaise)}
            </p>
          </div>

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 flex items-start gap-2 text-xs text-rose-700">
              <AlertCircle className="h-4 w-4 flex-shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <p className="text-xs font-medium text-slate-700 mb-2">Payment Method</p>
            <div className="grid grid-cols-3 gap-2.5">
              {PAYMENT_OPTIONS.map(({ value, label, icon: Icon }) => {
                const selected = paymentMethod === value;
                return (
                  <button
                    key={value}
                    type="button"
                    onClick={() => {
                      setPaymentMethod(value);
                      setError('');
                    }}
                    className={`flex flex-col items-center justify-center gap-1.5 py-3 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                      selected
                        ? 'bg-emerald-50 border-emerald-500 text-emerald-700'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {paymentMethod === 'cash' && (
            <div className="space-y-2">
              <label htmlFor="cash-tendered" className="block text-xs font-medium text-slate-700">
                Cash Received (optional, for change calculation)
              </label>
              <input
                id="cash-tendered"
                type="number"
                min="0"
                step="0.01"
                value={cashTendered}
                onChange={(e) => {
                  setCashTendered(e.target.value);
                  setError('');
                }}
                placeholder="e.g., 500.00"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:border-emerald-600"
              />
              {changePaise !== null && (
                <p className="text-xs font-medium text-emerald-700">
                  Change to return: {formatPaiseToInr(changePaise)}
                </p>
              )}
            </div>
          )}

          <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleConfirm}
              className="rounded-lg bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
            >
              {submitting ? 'Completing Sale...' : 'Confirm & Generate Bill'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
