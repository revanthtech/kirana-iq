import { Fragment, useEffect, useState, useCallback } from 'react';
import {
  Plus,
  Search,
  Boxes,
  History,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  SlidersHorizontal,
} from 'lucide-react';
import Card from '../components/ui/Card.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import StatusBadge from '../components/ui/StatusBadge.jsx';
import { LoadingState, ErrorBanner } from '../components/ui/Feedback.jsx';
import OpeningStockModal from '../components/inventory/OpeningStockModal.jsx';
import BatchAdjustmentModal from '../components/inventory/BatchAdjustmentModal.jsx';
import {
  fetchInventorySummary,
  fetchProductBatches,
  createOpeningStock,
  adjustBatchStock,
  fetchStockMovements,
  fetchProducts,
  fetchSuppliers,
} from '../services/apiClient.js';
import { formatPaiseToInr } from '../utils/currency.js';
import { useAuth } from '../context/AuthContext.jsx';

const STOCK_STATUS_BADGE = {
  in_stock: { label: 'In Stock', variant: 'success' },
  low_stock: { label: 'Low Stock', variant: 'warning' },
  out_of_stock: { label: 'Out of Stock', variant: 'danger' },
  expired_only: { label: 'Expired Only', variant: 'danger' },
};

const MOVEMENT_TYPE_LABELS = {
  opening_stock: 'Opening Stock',
  purchase_receipt: 'Purchase Receipt',
  sale_deduction: 'Sale Deduction',
  customer_return: 'Customer Return',
  expiry_writeoff: 'Expiry Write-off',
  damage_writeoff: 'Damage Write-off',
  manual_adjustment: 'Manual Adjustment',
};

export default function InventoryPage() {
  const { canManageCatalog } = useAuth();
  const [activeTab, setActiveTab] = useState('stock'); // 'stock' | 'ledger'

  // Stock & Batches state
  const [items, setItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [asOfDate, setAsOfDate] = useState('');
  const [stockPagination, setStockPagination] = useState({ page: 1, limit: 15, total: 0, totalPages: 1 });
  const [searchInput, setSearchInput] = useState('');
  const [stockFilters, setStockFilters] = useState({
    search: '',
    category: '',
    stockStatus: 'all',
    includeArchived: false,
    page: 1,
  });
  const [stockLoading, setStockLoading] = useState(true);
  const [stockError, setStockError] = useState('');

  // Expandable batches per product
  const [expandedProductId, setExpandedProductId] = useState(null);
  const [batchesState, setBatchesState] = useState({ loading: false, batches: [], error: '' });

  // Reference lists for modals
  const [activeProducts, setActiveProducts] = useState([]);
  const [activeSuppliers, setActiveSuppliers] = useState([]);
  const [openingModalOpen, setOpeningModalOpen] = useState(false);
  const [adjustModal, setAdjustModal] = useState({ open: false, batch: null });

  // Movement Ledger state
  const [movements, setMovements] = useState([]);
  const [movPagination, setMovPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
  const [movFilters, setMovFilters] = useState({
    movementType: '',
    productId: '',
    dateFrom: '',
    dateTo: '',
    page: 1,
  });
  const [movLoading, setMovLoading] = useState(false);
  const [movError, setMovError] = useState('');

  const loadInventory = useCallback(async () => {
    setStockLoading(true);
    setStockError('');
    try {
      const data = await fetchInventorySummary({
        ...stockFilters,
        includeArchived: stockFilters.includeArchived ? 'true' : 'false',
        limit: 15,
      });
      setItems(data.items);
      setAsOfDate(data.asOfDate);
      setStockPagination(data.pagination);
      setCategories(data.filters?.categories || []);
    } catch (err) {
      setStockError(err.message || 'Failed to load inventory.');
    } finally {
      setStockLoading(false);
    }
  }, [stockFilters]);

  const loadMovements = useCallback(async () => {
    setMovLoading(true);
    setMovError('');
    try {
      const data = await fetchStockMovements({ ...movFilters, limit: 20 });
      setMovements(data.items);
      setMovPagination(data.pagination);
    } catch (err) {
      setMovError(err.message || 'Failed to load stock movements.');
    } finally {
      setMovLoading(false);
    }
  }, [movFilters]);

  const loadReferenceData = useCallback(async () => {
    try {
      const [prodData, supData] = await Promise.all([
        fetchProducts({ status: 'active', limit: 100 }),
        fetchSuppliers({ status: 'active', limit: 100 }),
      ]);
      setActiveProducts(prodData.items || []);
      setActiveSuppliers(supData.items || []);
    } catch {
      // Non-blocking
    }
  }, []);

  useEffect(() => {
    loadInventory();
  }, [loadInventory]);

  useEffect(() => {
    if (activeTab === 'ledger') {
      loadMovements();
    }
  }, [activeTab, loadMovements]);

  useEffect(() => {
    loadReferenceData();
  }, [loadReferenceData]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setStockFilters((prev) =>
        prev.search === searchInput.trim()
          ? prev
          : { ...prev, search: searchInput.trim(), page: 1 }
      );
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const loadBatches = async (productId) => {
    setBatchesState({ loading: true, batches: [], error: '' });
    try {
      const data = await fetchProductBatches(productId);
      setBatchesState({ loading: false, batches: data.batches || [], error: '' });
    } catch (err) {
      setBatchesState({ loading: false, batches: [], error: err.message });
    }
  };

  const toggleExpand = async (productId) => {
    if (expandedProductId === productId) {
      setExpandedProductId(null);
      return;
    }
    setExpandedProductId(productId);
    await loadBatches(productId);
  };

  const handleOpeningStock = async (payload) => {
    await createOpeningStock(payload);
    await loadInventory();
    if (expandedProductId === payload.productId) {
      await loadBatches(payload.productId);
    }
    if (activeTab === 'ledger') {
      await loadMovements();
    }
  };

  const handleAdjustBatch = async (batchId, payload) => {
    await adjustBatchStock(batchId, payload);
    await loadInventory();
    if (expandedProductId) {
      await loadBatches(expandedProductId);
    }
    if (activeTab === 'ledger') {
      await loadMovements();
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Batch Inventory & Audit Ledger</h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Expired batches are excluded from sellable stock totals
            {asOfDate ? ` (as of ${asOfDate})` : ''}.
          </p>
        </div>
        {canManageCatalog ? (
          <button
            type="button"
            onClick={() => setOpeningModalOpen(true)}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 transition-colors cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Add Opening Stock
          </button>
        ) : (
          <StatusBadge variant="neutral">Read-only role</StatusBadge>
        )}
      </div>

      {/* Tabs */}
      <div className="border-b border-slate-200 flex gap-6">
        <button
          type="button"
          onClick={() => setActiveTab('stock')}
          className={`pb-3 inline-flex items-center gap-2 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
            activeTab === 'stock'
              ? 'border-emerald-600 text-emerald-700'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Boxes className="h-4 w-4" />
          Stock & Batches
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('ledger')}
          className={`pb-3 inline-flex items-center gap-2 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
            activeTab === 'ledger'
              ? 'border-emerald-600 text-emerald-700'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <History className="h-4 w-4" />
          Movement Ledger
        </button>
      </div>

      {/* Tab 1: Stock & Batches */}
      {activeTab === 'stock' && (
        <div className="space-y-4">
          <Card bodyClassName="p-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="relative">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search product, SKU, barcode..."
                  className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-600"
                />
              </div>

              <select
                aria-label="Filter by category"
                value={stockFilters.category}
                onChange={(e) =>
                  setStockFilters((p) => ({ ...p, category: e.target.value, page: 1 }))
                }
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:outline-none focus:border-emerald-600"
              >
                <option value="">All categories</option>
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by stock status"
                value={stockFilters.stockStatus}
                onChange={(e) =>
                  setStockFilters((p) => ({ ...p, stockStatus: e.target.value, page: 1 }))
                }
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:outline-none focus:border-emerald-600"
              >
                <option value="all">All stock states</option>
                <option value="in_stock">In stock</option>
                <option value="low_stock">Low stock</option>
                <option value="out_of_stock">Out of stock</option>
                <option value="has_expired">Has expired batch</option>
              </select>

              <label className="inline-flex items-center gap-2 text-xs text-slate-600 px-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={stockFilters.includeArchived}
                  onChange={(e) =>
                    setStockFilters((p) => ({
                      ...p,
                      includeArchived: e.target.checked,
                      page: 1,
                    }))
                  }
                  className="h-4 w-4 rounded border-slate-300 text-emerald-600"
                />
                Include archived products
              </label>
            </div>
          </Card>

          {stockError && <ErrorBanner message={stockError} onRetry={loadInventory} />}

          <Card bodyClassName="p-0 overflow-hidden">
            {stockLoading ? (
              <div className="p-6">
                <LoadingState label="Loading inventory batches..." />
              </div>
            ) : items.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={Boxes}
                  title="No inventory items found"
                  description="Add products and receive a purchase or opening stock to track batch-level inventory."
                />
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="w-8 px-3 py-3" />
                        <th className="px-4 py-3 font-medium">Product</th>
                        <th className="px-4 py-3 font-medium text-right whitespace-nowrap">
                          Sellable Qty
                        </th>
                        <th className="px-4 py-3 font-medium text-right whitespace-nowrap">
                          Expired Qty
                        </th>
                        <th className="px-4 py-3 font-medium whitespace-nowrap">
                          Batches
                        </th>
                        <th className="px-4 py-3 font-medium whitespace-nowrap">
                          Earliest Expiry
                        </th>
                        <th className="px-4 py-3 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {items.map((item) => {
                        const isExpanded = expandedProductId === item.productId;
                        const badge = STOCK_STATUS_BADGE[item.stockStatus] || {
                          label: item.stockStatus,
                          variant: 'neutral',
                        };
                        return (
                          <Fragment key={item.productId}>
                            <tr
                              onClick={() => toggleExpand(item.productId)}
                              className="hover:bg-slate-50/80 transition-colors cursor-pointer"
                            >
                              <td className="px-3 py-3 text-slate-400">
                                {isExpanded ? (
                                  <ChevronDown className="h-4 w-4" />
                                ) : (
                                  <ChevronRight className="h-4 w-4" />
                                )}
                              </td>
                              <td className="px-4 py-3">
                                <p className="font-medium text-slate-900">
                                  {item.name}
                                  {!item.isActive && (
                                    <span className="ml-2 text-[11px] font-normal text-slate-400">
                                      (archived)
                                    </span>
                                  )}
                                </p>
                                <p className="text-xs text-slate-500 font-mono">
                                  {item.sku} • {item.category} • Reorder: {item.reorderLevel}{' '}
                                  {item.unit}
                                </p>
                              </td>
                              <td className="px-4 py-3 text-right whitespace-nowrap font-semibold text-slate-900">
                                {item.sellableQty} {item.unit}
                              </td>
                              <td className="px-4 py-3 text-right whitespace-nowrap">
                                {item.expiredQty > 0 ? (
                                  <span className="font-medium text-rose-600">
                                    {item.expiredQty} {item.unit}
                                  </span>
                                ) : (
                                  <span className="text-slate-400">0</span>
                                )}
                              </td>
                              <td className="px-4 py-3 whitespace-nowrap text-xs text-slate-600">
                                {item.activeSellableBatchCount} active / {item.totalBatchCount} total
                              </td>
                              <td className="px-4 py-3 whitespace-nowrap text-xs text-slate-600">
                                {item.earliestExpiryDate || '—'}
                              </td>
                              <td className="px-4 py-3 whitespace-nowrap">
                                <StatusBadge variant={badge.variant} dot>
                                  {badge.label}
                                </StatusBadge>
                              </td>
                            </tr>

                            {isExpanded && (
                              <tr className="bg-slate-50/70">
                                <td colSpan={7} className="px-6 py-4">
                                  {batchesState.loading && (
                                    <LoadingState label="Loading batches..." />
                                  )}
                                  {batchesState.error && (
                                    <ErrorBanner message={batchesState.error} />
                                  )}
                                  {!batchesState.loading && !batchesState.error && (
                                    batchesState.batches.length === 0 ? (
                                      <p className="text-xs text-slate-500">
                                        No batches recorded for this product yet.
                                      </p>
                                    ) : (
                                      <div className="overflow-x-auto bg-white border border-slate-200 rounded-lg">
                                        <table className="w-full text-xs text-left">
                                          <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
                                            <tr>
                                              <th className="px-3 py-2">Batch Code</th>
                                              <th className="px-3 py-2">Supplier</th>
                                              <th className="px-3 py-2">Received</th>
                                              <th className="px-3 py-2">Expiry</th>
                                              <th className="px-3 py-2 text-right">Remaining / Initial</th>
                                              <th className="px-3 py-2 text-right">Unit Cost</th>
                                              <th className="px-3 py-2">Status</th>
                                              {canManageCatalog && (
                                                <th className="px-3 py-2 text-right">Action</th>
                                              )}
                                            </tr>
                                          </thead>
                                          <tbody className="divide-y divide-slate-100">
                                            {batchesState.batches.map((b) => (
                                              <tr key={b.id}>
                                                <td className="px-3 py-2 font-mono text-slate-900">
                                                  {b.batchCode}
                                                </td>
                                                <td className="px-3 py-2 text-slate-600">
                                                  {b.supplierName || 'Opening Stock'}
                                                </td>
                                                <td className="px-3 py-2 text-slate-600">
                                                  {b.receivedDate}
                                                </td>
                                                <td className="px-3 py-2 text-slate-700">
                                                  {b.expiryDate || 'No expiry'}
                                                </td>
                                                <td className="px-3 py-2 text-right font-medium text-slate-900">
                                                  {b.remainingQty} / {b.initialQty} {b.productUnit}
                                                </td>
                                                <td className="px-3 py-2 text-right text-slate-700">
                                                  {formatPaiseToInr(b.unitCostPaise)}
                                                </td>
                                                <td className="px-3 py-2">
                                                  <StatusBadge
                                                    variant={
                                                      b.isExpired
                                                        ? 'danger'
                                                        : b.isSellable
                                                        ? 'success'
                                                        : 'neutral'
                                                    }
                                                  >
                                                    {b.isExpired && b.status === 'active'
                                                      ? 'expired (date)'
                                                      : b.status}
                                                  </StatusBadge>
                                                </td>
                                                {canManageCatalog && (
                                                  <td className="px-3 py-2 text-right">
                                                    <button
                                                      type="button"
                                                      onClick={(e) => {
                                                        e.stopPropagation();
                                                        setAdjustModal({ open: true, batch: b });
                                                      }}
                                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 bg-white text-[11px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                                                    >
                                                      <SlidersHorizontal className="h-3 w-3" />
                                                      Adjust
                                                    </button>
                                                  </td>
                                                )}
                                              </tr>
                                            ))}
                                          </tbody>
                                        </table>
                                      </div>
                                    )
                                  )}
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="px-4 py-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                  <span>
                    Page {stockPagination.page} of {stockPagination.totalPages} (
                    {stockPagination.total} total)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={stockPagination.page <= 1}
                      onClick={() => setStockFilters((p) => ({ ...p, page: p.page - 1 }))}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      Prev
                    </button>
                    <button
                      type="button"
                      disabled={stockPagination.page >= stockPagination.totalPages}
                      onClick={() => setStockFilters((p) => ({ ...p, page: p.page + 1 }))}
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
        </div>
      )}

      {/* Tab 2: Movement Ledger */}
      {activeTab === 'ledger' && (
        <div className="space-y-4">
          <Card bodyClassName="p-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <select
                aria-label="Filter by movement type"
                value={movFilters.movementType}
                onChange={(e) =>
                  setMovFilters((p) => ({ ...p, movementType: e.target.value, page: 1 }))
                }
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:outline-none focus:border-emerald-600"
              >
                <option value="">All movement types</option>
                {Object.entries(MOVEMENT_TYPE_LABELS).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by product"
                value={movFilters.productId}
                onChange={(e) =>
                  setMovFilters((p) => ({ ...p, productId: e.target.value, page: 1 }))
                }
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:outline-none focus:border-emerald-600"
              >
                <option value="">All products</option>
                {activeProducts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.sku})
                  </option>
                ))}
              </select>

              <input
                type="date"
                aria-label="From date"
                value={movFilters.dateFrom}
                onChange={(e) =>
                  setMovFilters((p) => ({ ...p, dateFrom: e.target.value, page: 1 }))
                }
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:outline-none focus:border-emerald-600"
              />

              <input
                type="date"
                aria-label="To date"
                value={movFilters.dateTo}
                onChange={(e) =>
                  setMovFilters((p) => ({ ...p, dateTo: e.target.value, page: 1 }))
                }
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:outline-none focus:border-emerald-600"
              />
            </div>
          </Card>

          {movError && <ErrorBanner message={movError} onRetry={loadMovements} />}

          <Card bodyClassName="p-0 overflow-hidden">
            {movLoading ? (
              <div className="p-6">
                <LoadingState label="Loading movement ledger..." />
              </div>
            ) : movements.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={History}
                  title="No stock movements found"
                  description="Try adjusting your filters or record a stock movement."
                />
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-4 py-3 font-medium">Timestamp</th>
                        <th className="px-4 py-3 font-medium">Product / Batch</th>
                        <th className="px-4 py-3 font-medium">Type</th>
                        <th className="px-4 py-3 font-medium text-right">Change</th>
                        <th className="px-4 py-3 font-medium text-right">Balance After</th>
                        <th className="px-4 py-3 font-medium">Reason / Ref</th>
                        <th className="px-4 py-3 font-medium">Actor</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {movements.map((mov) => (
                        <tr key={mov.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                            {mov.createdAt.replace('T', ' ').slice(0, 16)}
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-medium text-slate-900">{mov.productName}</p>
                            <p className="font-mono text-[11px] text-slate-500">{mov.batchCode}</p>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <StatusBadge
                              variant={mov.quantityDelta > 0 ? 'success' : 'warning'}
                            >
                              {MOVEMENT_TYPE_LABELS[mov.movementType] || mov.movementType}
                            </StatusBadge>
                          </td>
                          <td
                            className={`px-4 py-3 whitespace-nowrap text-right font-semibold ${
                              mov.quantityDelta > 0 ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {mov.quantityDelta > 0 ? `+${mov.quantityDelta}` : mov.quantityDelta}{' '}
                            {mov.productUnit}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-right text-slate-800">
                            {mov.balanceAfter} {mov.productUnit}
                          </td>
                          <td className="px-4 py-3 max-w-xs">
                            <p className="text-slate-700 truncate">{mov.reason || '—'}</p>
                            {mov.referenceType && (
                              <p className="text-[10px] text-slate-400 font-mono">
                                {mov.referenceType}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                            {mov.performedByName || 'System'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="px-4 py-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                  <span>
                    Page {movPagination.page} of {movPagination.totalPages} ({movPagination.total}{' '}
                    total)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={movPagination.page <= 1}
                      onClick={() => setMovFilters((p) => ({ ...p, page: p.page - 1 }))}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      Prev
                    </button>
                    <button
                      type="button"
                      disabled={movPagination.page >= movPagination.totalPages}
                      onClick={() => setMovFilters((p) => ({ ...p, page: p.page + 1 }))}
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
        </div>
      )}

      <OpeningStockModal
        open={openingModalOpen}
        products={activeProducts}
        suppliers={activeSuppliers}
        onClose={() => setOpeningModalOpen(false)}
        onSubmit={handleOpeningStock}
      />

      <BatchAdjustmentModal
        open={adjustModal.open}
        batch={adjustModal.batch}
        onClose={() => setAdjustModal({ open: false, batch: null })}
        onSubmit={handleAdjustBatch}
      />
    </div>
  );
}
