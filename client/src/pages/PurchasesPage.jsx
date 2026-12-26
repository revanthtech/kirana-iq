import { useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Plus,
  Search,
  ShoppingCart,
  Sparkles,
  Eye,
  ChevronLeft,
  ChevronRight,
  X,
} from 'lucide-react';
import Card from '../components/ui/Card.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import StatusBadge from '../components/ui/StatusBadge.jsx';
import { LoadingState, ErrorBanner } from '../components/ui/Feedback.jsx';
import PurchaseFormModal from '../components/purchases/PurchaseFormModal.jsx';
import SmartReorderTab from '../components/purchases/SmartReorderTab.jsx';
import {
  fetchPurchases,
  fetchPurchaseById,
  createPurchase,
  fetchSuppliers,
  fetchProducts,
} from '../services/apiClient.js';
import { formatPaiseToInr } from '../utils/currency.js';
import { useAuth } from '../context/AuthContext.jsx';

export default function PurchasesPage() {
  const { canManageCatalog } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get('tab') === 'reorder' ? 'reorder' : 'history';

  const setActiveTab = (tab) => {
    if (tab === 'reorder') {
      setSearchParams({ tab: 'reorder' });
    } else {
      setSearchParams({});
    }
  };

  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 15, total: 0, totalPages: 1 });
  const [suppliers, setSuppliers] = useState([]);
  const [products, setProducts] = useState([]);

  const [searchInput, setSearchInput] = useState('');
  const [filters, setFilters] = useState({
    search: '',
    supplierId: '',
    status: 'all',
    page: 1,
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [modalPrefill, setModalPrefill] = useState(null);

  const [detail, setDetail] = useState({ open: false, loading: false, data: null, error: '' });

  const loadPurchases = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchPurchases({ ...filters, limit: 15 });
      setItems(data.items);
      setPagination(data.pagination);
    } catch (err) {
      setError(err.message || 'Failed to load purchases.');
    } finally {
      setLoading(false);
    }
  }, [filters]);

  const loadReferenceData = useCallback(async () => {
    try {
      const [supData, prodData] = await Promise.all([
        fetchSuppliers({ status: 'active', limit: 100 }),
        fetchProducts({ status: 'active', limit: 100 }),
      ]);
      setSuppliers(supData.items || []);
      setProducts(prodData.items || []);
    } catch {
      // Non-blocking for read-only list view
    }
  }, []);

  useEffect(() => {
    loadPurchases();
  }, [loadPurchases]);

  useEffect(() => {
    loadReferenceData();
  }, [loadReferenceData]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setFilters((prev) =>
        prev.search === searchInput.trim()
          ? prev
          : { ...prev, search: searchInput.trim(), page: 1 }
      );
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const openDetail = async (purchaseId) => {
    setDetail({ open: true, loading: true, data: null, error: '' });
    try {
      const data = await fetchPurchaseById(purchaseId);
      setDetail({ open: true, loading: false, data, error: '' });
    } catch (err) {
      setDetail({ open: true, loading: false, data: null, error: err.message });
    }
  };

  const handleReceivePurchase = async (payload) => {
    await createPurchase(payload);
    setModalPrefill(null);
    await loadPurchases();
  };

  const handleReorderPrefill = (suggestion) => {
    setModalPrefill({
      supplierId: suggestion.supplierId || '',
      productId: suggestion.productId,
      quantity: suggestion.recommendedOrderQty,
      notes: `Smart Reorder: ${suggestion.productName} (usable: ${suggestion.usableSellableQty}, missed: ${suggestion.confirmedMissedDemandQty})`,
    });
    setModalOpen(true);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Purchases & Goods Received</h2>
          <p className="text-sm text-slate-500 mt-0.5">
            {pagination.total} {pagination.total === 1 ? 'purchase' : 'purchases'} recorded.
          </p>
        </div>
        {canManageCatalog ? (
          <button
            type="button"
            onClick={() => {
              setModalPrefill(null);
              setModalOpen(true);
            }}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 transition-colors cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Record Purchase
          </button>
        ) : (
          <StatusBadge variant="neutral">Read-only role</StatusBadge>
        )}
      </div>

      {/* Tabs */}
      <div className="border-b border-slate-200 flex gap-6">
        <button
          type="button"
          onClick={() => setActiveTab('history')}
          className={`pb-3 inline-flex items-center gap-2 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
            activeTab === 'history'
              ? 'border-emerald-600 text-emerald-700'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <ShoppingCart className="h-4 w-4" />
          Purchase History
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('reorder')}
          className={`pb-3 inline-flex items-center gap-2 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
            activeTab === 'reorder'
              ? 'border-emerald-600 text-emerald-700'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Sparkles className="h-4 w-4" />
          Smart Reorder
        </button>
      </div>

      {activeTab === 'reorder' && (
        <SmartReorderTab
          canManageCatalog={canManageCatalog}
          onRecordPurchase={handleReorderPrefill}
        />
      )}

      {activeTab === 'history' && (
      <>
      <Card bodyClassName="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search invoice, supplier, or notes..."
              className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
            />
          </div>

          <select
            aria-label="Filter by supplier"
            value={filters.supplierId}
            onChange={(e) => setFilters((p) => ({ ...p, supplierId: e.target.value, page: 1 }))}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:outline-none focus:border-emerald-600"
          >
            <option value="">All suppliers</option>
            {suppliers.map((sup) => (
              <option key={sup.id} value={sup.id}>
                {sup.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by status"
            value={filters.status}
            onChange={(e) => setFilters((p) => ({ ...p, status: e.target.value, page: 1 }))}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:outline-none focus:border-emerald-600"
          >
            <option value="all">All statuses</option>
            <option value="received">Received</option>
            <option value="draft">Draft</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>
      </Card>

      {error && <ErrorBanner message={error} onRetry={loadPurchases} />}

      <Card bodyClassName="p-0 overflow-hidden">
        {loading ? (
          <div className="p-6">
            <LoadingState label="Loading purchases..." />
          </div>
        ) : items.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={ShoppingCart}
              title="No purchases found"
              description="Record a supplier delivery to automatically create batches and stock movement audit records."
            />
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-medium">Invoice</th>
                    <th className="px-4 py-3 font-medium">Supplier</th>
                    <th className="px-4 py-3 font-medium whitespace-nowrap">Date</th>
                    <th className="px-4 py-3 font-medium text-right whitespace-nowrap">Lines</th>
                    <th className="px-4 py-3 font-medium text-right whitespace-nowrap">Total Cost</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.map((po) => (
                    <tr key={po.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className="font-mono text-xs font-medium text-slate-900">
                          {po.invoiceNumber || 'No invoice #'}
                        </p>
                        {po.isDemo && (
                          <span className="text-[10px] uppercase tracking-wide font-medium text-amber-700">
                            Demo
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-slate-800">{po.supplierName}</p>
                        {po.notes && (
                          <p className="text-xs text-slate-500 line-clamp-1 max-w-xs">{po.notes}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-xs text-slate-600">
                        {po.purchasedAt.slice(0, 10)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-right text-slate-700">
                        {po.itemCount}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-right font-medium text-slate-900">
                        {formatPaiseToInr(po.totalCostPaise)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <StatusBadge
                          variant={po.status === 'received' ? 'success' : 'neutral'}
                          dot
                        >
                          {po.status}
                        </StatusBadge>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-right">
                        <button
                          type="button"
                          onClick={() => openDetail(po.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          View
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="px-4 py-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <span>
                Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={pagination.page <= 1}
                  onClick={() => setFilters((p) => ({ ...p, page: p.page - 1 }))}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Prev
                </button>
                <button
                  type="button"
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => setFilters((p) => ({ ...p, page: p.page + 1 }))}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </>
        )}
      </Card>
      </>
      )}

      {/* Detail Modal */}
      {detail.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-[1px]">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-3xl bg-white rounded-2xl border border-slate-200 shadow-xl max-h-[90vh] flex flex-col"
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">Purchase Detail</h3>
              <button
                type="button"
                onClick={() => setDetail({ open: false, loading: false, data: null, error: '' })}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto space-y-4">
              {detail.loading && <LoadingState label="Loading purchase items..." />}
              {detail.error && <ErrorBanner message={detail.error} />}
              {detail.data && (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-slate-50 rounded-xl p-4 border border-slate-200">
                    <div>
                      <p className="text-slate-500">Invoice</p>
                      <p className="font-mono font-medium text-slate-900 mt-0.5">
                        {detail.data.purchase.invoiceNumber || '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Supplier</p>
                      <p className="font-medium text-slate-900 mt-0.5">
                        {detail.data.purchase.supplierName}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Date</p>
                      <p className="font-medium text-slate-900 mt-0.5">
                        {detail.data.purchase.purchasedAt.slice(0, 10)}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Total Cost</p>
                      <p className="font-semibold text-slate-900 mt-0.5">
                        {formatPaiseToInr(detail.data.purchase.totalCostPaise)}
                      </p>
                    </div>
                  </div>

                  <div className="overflow-x-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
                        <tr>
                          <th className="px-3 py-2.5">Product</th>
                          <th className="px-3 py-2.5">Batch</th>
                          <th className="px-3 py-2.5">Expiry</th>
                          <th className="px-3 py-2.5 text-right">Qty</th>
                          <th className="px-3 py-2.5 text-right">Unit Cost</th>
                          <th className="px-3 py-2.5 text-right">Line Total</th>
                          <th className="px-3 py-2.5">Batch Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {detail.data.items.map((line) => (
                          <tr key={line.id}>
                            <td className="px-3 py-2.5">
                              <p className="font-medium text-slate-900">{line.productName}</p>
                              <p className="font-mono text-[10px] text-slate-500">
                                {line.productSku}
                              </p>
                            </td>
                            <td className="px-3 py-2.5 font-mono text-slate-800">
                              {line.batchCode}
                            </td>
                            <td className="px-3 py-2.5 text-slate-600">
                              {line.expiryDate || '—'}
                            </td>
                            <td className="px-3 py-2.5 text-right text-slate-800">
                              {line.quantity} {line.productUnit}
                            </td>
                            <td className="px-3 py-2.5 text-right text-slate-700">
                              {formatPaiseToInr(line.unitCostPaise)}
                            </td>
                            <td className="px-3 py-2.5 text-right font-medium text-slate-900">
                              {formatPaiseToInr(line.lineTotalPaise)}
                            </td>
                            <td className="px-3 py-2.5">
                              <StatusBadge variant={line.batchStatus === 'active' ? 'success' : 'neutral'}>
                                {line.batchStatus || 'n/a'}
                                {line.batchRemainingQty !== null ? ` (${line.batchRemainingQty})` : ''}
                              </StatusBadge>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      <PurchaseFormModal
        open={modalOpen}
        suppliers={suppliers}
        products={products}
        prefill={modalPrefill}
        onClose={() => {
          setModalOpen(false);
          setModalPrefill(null);
        }}
        onSubmit={handleReceivePurchase}
      />
    </div>
  );
}
