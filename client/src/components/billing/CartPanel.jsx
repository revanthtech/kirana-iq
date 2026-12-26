import { Minus, Plus, Trash2, ShoppingBag, CreditCard } from 'lucide-react';
import { formatPaiseToInr, parseRupeesToPaise } from '../../utils/currency.js';

export default function CartPanel({
  cart,
  discountRupees,
  onDiscountChange,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
  onCheckoutClick,
}) {
  const subtotalPaise = cart.reduce(
    (sum, item) => sum + Math.round(item.quantity * item.sellingPricePaise),
    0
  );
  const parsedDiscount = discountRupees.trim() === '' ? 0 : parseRupeesToPaise(discountRupees);
  const discountValid =
    Number.isInteger(parsedDiscount) && parsedDiscount >= 0 && parsedDiscount <= subtotalPaise;
  const discountPaise = discountValid ? parsedDiscount : 0;
  const totalPaise = Math.max(0, subtotalPaise - discountPaise);

  const hasInsufficientStock = cart.some(
    (item) => item.quantity <= 0 || item.quantity > item.sellableQty
  );

  const canCheckout = cart.length > 0 && discountValid && !hasInsufficientStock;

  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col lg:sticky lg:top-24 lg:max-h-[calc(100vh-8rem)]">
      <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ShoppingBag className="h-4.5 w-4.5 text-emerald-600" />
          <h3 className="text-sm font-semibold text-slate-900">
            Current Cart ({cart.length})
          </h3>
        </div>
        {cart.length > 0 && (
          <button
            type="button"
            onClick={onClearCart}
            className="text-xs font-medium text-rose-600 hover:text-rose-700 cursor-pointer"
          >
            Clear
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-slate-100 min-h-[180px]">
        {cart.length === 0 ? (
          <div className="px-5 py-12 text-center">
            <p className="text-sm font-medium text-slate-600">Cart is empty</p>
            <p className="text-xs text-slate-400 mt-1">
              Scan a barcode or click any in-stock product to add it.
            </p>
          </div>
        ) : (
          cart.map((item) => {
            const lineTotal = Math.round(item.quantity * item.sellingPricePaise);
            const overStock = item.quantity > item.sellableQty;
            return (
              <div key={item.productId} className="px-4 py-3 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">{item.name}</p>
                    <p className="text-xs text-slate-500">
                      {formatPaiseToInr(item.sellingPricePaise)} / {item.unit} • Avail:{' '}
                      <span className={overStock ? 'text-rose-600 font-medium' : 'text-slate-700'}>
                        {item.sellableQty} {item.unit}
                      </span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveItem(item.productId)}
                    title="Remove item"
                    className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex items-center border border-slate-200 rounded-lg bg-slate-50">
                    <button
                      type="button"
                      onClick={() => onUpdateQty(item.productId, item.quantity - 1)}
                      aria-label={`Decrease ${item.name} quantity`}
                      className="p-1.5 text-slate-600 hover:bg-slate-200/70 rounded-l-lg cursor-pointer"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <input
                      type="number"
                      min="0.001"
                      step="any"
                      value={item.quantity}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (Number.isFinite(val)) onUpdateQty(item.productId, val);
                      }}
                      aria-label={`${item.name} quantity`}
                      className="w-16 text-center text-xs font-medium bg-white py-1.5 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => onUpdateQty(item.productId, item.quantity + 1)}
                      disabled={item.quantity >= item.sellableQty}
                      aria-label={`Increase ${item.name} quantity`}
                      className="p-1.5 text-slate-600 hover:bg-slate-200/70 rounded-r-lg disabled:opacity-30 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <p className="text-sm font-semibold text-slate-900">
                    {formatPaiseToInr(lineTotal)}
                  </p>
                </div>

                {overStock && (
                  <p className="text-[11px] text-rose-600">
                    Only {item.sellableQty} {item.unit} available in non-expired active stock.
                  </p>
                )}
              </div>
            );
          })
        )}
      </div>

      <div className="p-4 border-t border-slate-200 bg-slate-50/70 rounded-b-xl space-y-3">
        <div className="flex items-center justify-between text-xs text-slate-600">
          <span>Subtotal</span>
          <span className="font-medium text-slate-800">{formatPaiseToInr(subtotalPaise)}</span>
        </div>

        <div className="flex items-center justify-between gap-3 text-xs text-slate-600">
          <label htmlFor="pos-discount">Bill Discount (₹)</label>
          <input
            id="pos-discount"
            type="number"
            min="0"
            step="0.01"
            value={discountRupees}
            onChange={(e) => onDiscountChange(e.target.value)}
            placeholder="0.00"
            className={`w-28 text-right rounded-md border px-2 py-1 text-xs bg-white focus:outline-none ${
              discountValid
                ? 'border-slate-300 focus:border-emerald-600'
                : 'border-rose-300 focus:border-rose-500'
            }`}
          />
        </div>
        {!discountValid && (
          <p className="text-[11px] text-rose-600">
            Discount must be between ₹0.00 and subtotal.
          </p>
        )}

        <div className="pt-2 border-t border-slate-200 flex items-center justify-between">
          <span className="text-sm font-semibold text-slate-900">Total (est.)</span>
          <span className="text-lg font-bold text-emerald-700">
            {formatPaiseToInr(totalPaise)}
          </span>
        </div>

        <button
          type="button"
          disabled={!canCheckout}
          onClick={onCheckoutClick}
          className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
        >
          <CreditCard className="h-4 w-4" />
          Proceed to Payment
        </button>

        <p className="text-[10px] text-slate-400 text-center">
          Final prices, totals, and FEFO batch deductions are verified by the server.
        </p>
      </div>
    </div>
  );
}
