import { X, Printer, CheckCircle2 } from 'lucide-react';
import { formatPaiseToInr } from '../../utils/currency.js';

export default function ReceiptModal({ open, saleData, store, onClose, title = 'Customer Receipt' }) {
  if (!open || !saleData?.sale) return null;

  const { sale, items = [] } = saleData;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-[1px]">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-xl max-h-[92vh] flex flex-col"
      >
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between flex-shrink-0">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4.5 w-4.5 text-emerald-600" />
            <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close receipt"
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto flex-1">
          <div
            id="kiranaiq-printable-receipt"
            className="bg-white border border-slate-200 rounded-xl p-5 text-slate-900 space-y-4"
          >
            <div className="text-center border-b border-dashed border-slate-300 pb-3">
              <p className="text-base font-bold">{store?.name || 'KiranaIQ Store'}</p>
              <p className="text-[11px] text-slate-500">
                {store?.code}
                {store?.city ? ` • ${store.city}` : ''}
                {store?.state ? `, ${store.state}` : ''}
              </p>
              <p className="text-[11px] text-slate-400 mt-1">Tax / Retail Bill Receipt</p>
            </div>

            <div className="grid grid-cols-2 gap-y-1 text-xs">
              <span className="text-slate-500">Bill No:</span>
              <span className="text-right font-mono font-semibold">{sale.billNumber}</span>
              <span className="text-slate-500">Date:</span>
              <span className="text-right">{sale.soldAt.replace('T', ' ').slice(0, 16)}</span>
              <span className="text-slate-500">Payment:</span>
              <span className="text-right uppercase font-medium">{sale.paymentMethod}</span>
              <span className="text-slate-500">Cashier:</span>
              <span className="text-right">{sale.cashierName || 'Staff'}</span>
            </div>

            <div className="border-t border-b border-dashed border-slate-300 py-3 space-y-2">
              <div className="flex justify-between text-[11px] font-semibold uppercase text-slate-500">
                <span>Item / Batch Allocation</span>
                <span>Amount</span>
              </div>
              {items.map((item) => (
                <div key={item.id} className="flex justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900">{item.productName}</p>
                    <p className="text-[11px] text-slate-500">
                      {item.quantity} {item.productUnit} × {formatPaiseToInr(item.unitPricePaise)}
                    </p>
                    <p className="text-[10px] font-mono text-slate-400">
                      Batch: {item.batchCode}
                      {item.batchExpiryDate ? ` (Exp: ${item.batchExpiryDate})` : ''}
                    </p>
                  </div>
                  <span className="font-medium whitespace-nowrap">
                    {formatPaiseToInr(item.lineTotalPaise)}
                  </span>
                </div>
              ))}
            </div>

            <div className="space-y-1 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span>{formatPaiseToInr(sale.subtotalPaise)}</span>
              </div>
              {sale.discountPaise > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>Discount</span>
                  <span>-{formatPaiseToInr(sale.discountPaise)}</span>
                </div>
              )}
              <div className="flex justify-between text-sm font-bold text-slate-900 pt-1.5 border-t border-slate-200">
                <span>Total Paid</span>
                <span>{formatPaiseToInr(sale.totalPaise)}</span>
              </div>
            </div>

            <p className="text-center text-[11px] text-slate-400 pt-2">
              Thank you for shopping with us!
            </p>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-slate-100 flex items-center justify-end gap-2.5 flex-shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Close
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" />
            Print Receipt
          </button>
        </div>
      </div>
    </div>
  );
}
