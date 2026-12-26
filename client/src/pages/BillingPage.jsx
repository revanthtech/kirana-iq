import { useEffect, useState, useCallback, useRef } from 'react';
import {
  Search,
  ScanBarcode,
  Camera,
  ReceiptText,
  History,
  Plus,
  Package,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import Card from '../components/ui/Card.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import StatusBadge from '../components/ui/StatusBadge.jsx';
import { LoadingState, ErrorBanner } from '../components/ui/Feedback.jsx';
import CartPanel from '../components/billing/CartPanel.jsx';
import CheckoutModal from '../components/billing/CheckoutModal.jsx';
import ReceiptModal from '../components/billing/ReceiptModal.jsx';
import SalesHistoryTab from '../components/billing/SalesHistoryTab.jsx';
import CameraBarcodeScannerModal from '../components/billing/CameraBarcodeScannerModal.jsx';
import { fetchPosCatalog, checkoutSale } from '../services/apiClient.js';
import { formatPaiseToInr, parseRupeesToPaise } from '../utils/currency.js';
import { useAuth } from '../context/AuthContext.jsx';

export default function BillingPage() {
  const { store } = useAuth();
  const [activeTab, setActiveTab] = useState('pos'); // 'pos' | 'history'
  const searchInputRef = useRef(null);

  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [catalog, setCatalog] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [scanFeedback, setScanFeedback] = useState(null); // { type: 'ok' | 'error', text }
  const [cart, setCart] = useState([]);
  const [discountRupees, setDiscountRupees] = useState('');
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [receiptData, setReceiptData] = useState(null);
  const [historyRefresh, setHistoryRefresh] = useState(0);

  const loadCatalog = useCallback(async (query = appliedSearch) => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchPosCatalog({ search: query, limit: 30 });
      setCatalog(data.items || []);
    } catch (err) {
      setError(err.message || 'Failed to load products.');
    } finally {
      setLoading(false);
    }
  }, [appliedSearch]);

  useEffect(() => {
    if (activeTab === 'pos') {
      loadCatalog();
    }
  }, [activeTab, loadCatalog]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setAppliedSearch(searchInput.trim());
    }, 200);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const addProductToCart = (product) => {
    if (!product || product.sellableQty <= 0) {
      setScanFeedback({
        type: 'error',
        text: `"${product?.name || 'Item'}" is out of sellable stock.`,
      });
      return;
    }

    setCart((prev) => {
      const existing = prev.find((i) => i.productId === product.id);
      if (existing) {
        if (existing.quantity + 1 > product.sellableQty) {
          setScanFeedback({
            type: 'error',
            text: `Max available stock reached for "${product.name}" (${product.sellableQty} ${product.unit}).`,
          });
          return prev;
        }
        return prev.map((i) =>
          i.productId === product.id
            ? {
                ...i,
                quantity: Math.round((i.quantity + 1) * 1000) / 1000,
                sellableQty: product.sellableQty,
              }
            : i
        );
      }
      return [
        ...prev,
        {
          productId: product.id,
          name: product.name,
          sku: product.sku,
          unit: product.unit,
          sellingPricePaise: product.sellingPricePaise,
          sellableQty: product.sellableQty,
          quantity: 1,
        },
      ];
    });

    setScanFeedback({ type: 'ok', text: `Added "${product.name}" to cart.` });
  };

  // Shared barcode lookup helper used by USB keyboard-wedge Enter AND Camera Scanner
  const lookupAndAddBarcode = async (rawCode) => {
    const code = String(rawCode || '').trim();
    if (!code) return { ok: false, message: 'Empty barcode.' };

    const data = await fetchPosCatalog({ search: code, limit: 10 });
    const items = data.items || [];
    const exactMatch = items.find(
      (p) =>
        (p.barcode && p.barcode.toLowerCase() === code.toLowerCase()) ||
        p.sku.toLowerCase() === code.toLowerCase()
    );
    const target = exactMatch || (items.length === 1 ? items[0] : null);

    if (!target) {
      const message = `No registered active product matched "${code}". Check barcode or add it in Products.`;
      setScanFeedback({ type: 'error', text: message });
      return { ok: false, message };
    }

    if (target.sellableQty <= 0) {
      const message = `"${target.name}" is out of sellable stock.`;
      setScanFeedback({ type: 'error', text: message });
      return { ok: false, message };
    }

    addProductToCart(target);
    return { ok: true, message: `Added "${target.name}" to cart (${formatPaiseToInr(target.sellingPricePaise)}).` };
  };

  // USB keyboard-wedge barcode scanners type the code and press Enter.
  const handleScannerKeyDown = async (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    const code = searchInput.trim();
    if (!code) return;

    try {
      const res = await lookupAndAddBarcode(code);
      if (res.ok) {
        setSearchInput('');
        setAppliedSearch('');
      }
    } catch (err) {
      setScanFeedback({ type: 'error', text: err.message });
    }
  };

  const updateCartQty = (productId, nextQty) => {
    if (nextQty <= 0) {
      setCart((prev) => prev.filter((i) => i.productId !== productId));
      return;
    }
    const rounded = Math.round(nextQty * 1000) / 1000;
    setCart((prev) =>
      prev.map((i) => (i.productId === productId ? { ...i, quantity: rounded } : i))
    );
  };

  const removeCartItem = (productId) => {
    setCart((prev) => prev.filter((i) => i.productId !== productId));
  };

  const subtotalPaise = cart.reduce(
    (sum, item) => sum + Math.round(item.quantity * item.sellingPricePaise),
    0
  );
  const parsedDiscount = discountRupees.trim() === '' ? 0 : parseRupeesToPaise(discountRupees);
  const safeDiscountPaise =
    Number.isInteger(parsedDiscount) && parsedDiscount >= 0 && parsedDiscount <= subtotalPaise
      ? parsedDiscount
      : 0;
  const estTotalPaise = Math.max(0, subtotalPaise - safeDiscountPaise);

  const handleConfirmCheckout = async ({ paymentMethod, discountPaise }) => {
    const result = await checkoutSale({
      paymentMethod,
      discountPaise,
      items: cart.map((item) => ({
        productId: item.productId,
        quantity: item.quantity,
      })),
    });

    setCheckoutOpen(false);
    setReceiptData(result);
    setCart([]);
    setDiscountRupees('');
    setScanFeedback({
      type: 'ok',
      text: `Sale ${result.sale.billNumber} completed using FEFO batch deduction.`,
    });
    setHistoryRefresh((n) => n + 1);
    await loadCatalog('');
    searchInputRef.current?.focus();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Billing & Point of Sale (POS)</h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Automatic FEFO batch deduction with atomic stock movement logging.
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="border-b border-slate-200 flex gap-6">
        <button
          type="button"
          onClick={() => setActiveTab('pos')}
          className={`pb-3 inline-flex items-center gap-2 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
            activeTab === 'pos'
              ? 'border-emerald-600 text-emerald-700'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <ReceiptText className="h-4 w-4" />
          POS Checkout
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('history')}
          className={`pb-3 inline-flex items-center gap-2 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
            activeTab === 'history'
              ? 'border-emerald-600 text-emerald-700'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <History className="h-4 w-4" />
          Sales History
        </button>
      </div>

      {activeTab === 'pos' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: Barcode / Search & Product Grid */}
          <div className="lg:col-span-8 space-y-4">
            <Card bodyClassName="p-4 space-y-3">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    ref={searchInputRef}
                    type="search"
                    autoFocus
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    onKeyDown={handleScannerKeyDown}
                    placeholder="Scan barcode or search product name / SKU (press Enter to add)..."
                    className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-10 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
                  />
                  <ScanBarcode
                    className="h-4 w-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2"
                    title="USB keyboard-wedge barcode scanner ready"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setCameraOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 whitespace-nowrap cursor-pointer"
                >
                  <Camera className="h-4 w-4" />
                  <span className="hidden sm:inline">Scan Camera</span>
                </button>
              </div>

              {scanFeedback && (
                <div
                  className={`rounded-lg px-3 py-2 flex items-center gap-2 text-xs ${
                    scanFeedback.type === 'ok'
                      ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                      : 'bg-rose-50 border border-rose-200 text-rose-700'
                  }`}
                >
                  {scanFeedback.type === 'ok' ? (
                    <CheckCircle2 className="h-3.5 w-3.5 flex-shrink-0" />
                  ) : (
                    <AlertCircle className="h-3.5 w-3.5 flex-shrink-0" />
                  )}
                  <span>{scanFeedback.text}</span>
                </div>
              )}
            </Card>

            {error && <ErrorBanner message={error} onRetry={() => loadCatalog()} />}

            <Card bodyClassName="p-4">
              {loading ? (
                <LoadingState label="Loading sellable products..." />
              ) : catalog.length === 0 ? (
                <EmptyState
                  icon={Package}
                  title="No matching products"
                  description="Try another search term or add active products with stock in Inventory."
                />
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
                  {catalog.map((product) => {
                    const outOfStock = product.sellableQty <= 0;
                    return (
                      <button
                        key={product.id}
                        type="button"
                        disabled={outOfStock}
                        onClick={() => addProductToCart(product)}
                        className={`text-left rounded-xl border p-3.5 transition-colors flex flex-col justify-between gap-2 ${
                          outOfStock
                            ? 'bg-slate-50 border-slate-200 opacity-60 cursor-not-allowed'
                            : 'bg-white border-slate-200 hover:border-emerald-400 hover:bg-emerald-50/30 cursor-pointer'
                        }`}
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-sm font-medium text-slate-900 line-clamp-2">
                              {product.name}
                            </p>
                            {!outOfStock && (
                              <span className="h-6 w-6 rounded-full bg-emerald-50 text-emerald-700 flex items-center justify-center flex-shrink-0">
                                <Plus className="h-3.5 w-3.5" />
                              </span>
                            )}
                          </div>
                          <p className="font-mono text-[11px] text-slate-500 mt-1">
                            {product.sku}
                            {product.barcode ? ` • ${product.barcode}` : ''}
                          </p>
                        </div>

                        <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-slate-900">
                            {formatPaiseToInr(product.sellingPricePaise)}
                            <span className="text-[11px] font-normal text-slate-500">
                              /{product.unit}
                            </span>
                          </span>
                          <StatusBadge variant={outOfStock ? 'danger' : 'success'}>
                            {outOfStock ? 'Out of stock' : `${product.sellableQty} ${product.unit}`}
                          </StatusBadge>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </Card>
          </div>

          {/* Right: Cart Panel */}
          <div className="lg:col-span-4">
            <CartPanel
              cart={cart}
              discountRupees={discountRupees}
              onDiscountChange={setDiscountRupees}
              onUpdateQty={updateCartQty}
              onRemoveItem={removeCartItem}
              onClearCart={() => {
                setCart([]);
                setDiscountRupees('');
              }}
              onCheckoutClick={() => setCheckoutOpen(true)}
            />
          </div>
        </div>
      )}

      {activeTab === 'history' && (
        <SalesHistoryTab store={store} refreshSignal={historyRefresh} />
      )}

      <CheckoutModal
        open={checkoutOpen}
        totalPaise={estTotalPaise}
        discountPaise={safeDiscountPaise}
        onClose={() => setCheckoutOpen(false)}
        onConfirm={handleConfirmCheckout}
      />

      <ReceiptModal
        open={Boolean(receiptData)}
        saleData={receiptData}
        store={store}
        title="Sale Complete — Receipt"
        onClose={() => setReceiptData(null)}
      />

      <CameraBarcodeScannerModal
        open={cameraOpen}
        title="POS Camera Barcode Scanner"
        subtitle="Scan product barcodes to add them directly to the active bill."
        onClose={() => setCameraOpen(false)}
        onScanCode={lookupAndAddBarcode}
        keepOpenOnScan
      />
    </div>
  );
}
