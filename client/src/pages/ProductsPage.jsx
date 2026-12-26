import { useEffect, useState, useCallback } from 'react';
import {
  Plus,
  Search,
  Camera,
  Package,
  Edit2,
  Archive,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import Card from '../components/ui/Card.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import StatusBadge from '../components/ui/StatusBadge.jsx';
import { LoadingState, ErrorBanner } from '../components/ui/Feedback.jsx';
import ProductFormModal from '../components/products/ProductFormModal.jsx';
import CameraBarcodeScannerModal from '../components/billing/CameraBarcodeScannerModal.jsx';
import {
  fetchProducts,
  fetchSuppliers,
  createProduct,
  updateProduct,
  archiveProduct,
  restoreProduct,
} from '../services/apiClient.js';
import { formatPaiseToInr } from '../utils/currency.js';
import { useAuth } from '../context/AuthContext.jsx';

export default function ProductsPage() {
  const { canManageCatalog } = useAuth();

  const [items, setItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [activeSuppliers, setActiveSuppliers] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 15, total: 0, totalPages: 1 });

  const [searchInput, setSearchInput] = useState('');
  const [filters, setFilters] = useState({
    search: '',
    category: '',
    status: 'active',
    perishable: '',
    sortBy: 'name',
    sortOrder: 'asc',
    page: 1,
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modal, setModal] = useState({ open: false, mode: 'create', product: null });
  const [cameraOpen, setCameraOpen] = useState(false);
  const [actionBusyId, setActionBusyId] = useState(null);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchProducts({
        ...filters,
        limit: 15,
      });
      setItems(data.items);
      setPagination(data.pagination);
      setCategories(data.filters?.categories || []);
    } catch (err) {
      setError(err.message || 'Failed to load products.');
    } finally {
      setLoading(false);
    }
  }, [filters]);

  const loadSuppliersForSelect = useCallback(async () => {
    try {
      const data = await fetchSuppliers({ status: 'active', limit: 100 });
      setActiveSuppliers(data.items || []);
    } catch {
      // Non-blocking for catalog display
    }
  }, []);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  useEffect(() => {
    if (canManageCatalog) {
      loadSuppliersForSelect();
    }
  }, [canManageCatalog, loadSuppliersForSelect]);

  // Debounce search input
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

  const handleSaveProduct = async (payload) => {
    if (modal.mode === 'edit' && modal.product) {
      await updateProduct(modal.product.id, payload);
    } else {
      await createProduct(payload);
    }
    await loadProducts();
  };

  const handleToggleArchive = async (product) => {
    setActionBusyId(product.id);
    setError('');
    try {
      if (product.isActive) {
        await archiveProduct(product.id);
      } else {
        await restoreProduct(product.id);
      }
      await loadProducts();
    } catch (err) {
      setError(err.message || 'Action failed.');
    } finally {
      setActionBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Products Catalog</h2>
          <p className="text-sm text-slate-500 mt-0.5">
            {pagination.total} {pagination.total === 1 ? 'product' : 'products'} matching current
            filters.
          </p>
        </div>
        {canManageCatalog ? (
          <button
            type="button"
            onClick={() => setModal({ open: true, mode: 'create', product: null })}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 transition-colors cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Add Product
          </button>
        ) : (
          <StatusBadge variant="neutral">Read-only role</StatusBadge>
        )}
      </div>

      {/* Filters */}
      <Card bodyClassName="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="flex gap-2 lg:col-span-2">
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search name, SKU, barcode, or brand..."
                className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
              />
            </div>
            <button
              type="button"
              onClick={() => setCameraOpen(true)}
              title="Scan barcode with camera"
              aria-label="Scan barcode with camera"
              className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-2.5 text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Camera className="h-4 w-4" />
            </button>
          </div>

          <select
            aria-label="Filter by category"
            value={filters.category}
            onChange={(e) => setFilters((p) => ({ ...p, category: e.target.value, page: 1 }))}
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
            aria-label="Filter by status"
            value={filters.status}
            onChange={(e) => setFilters((p) => ({ ...p, status: e.target.value, page: 1 }))}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:outline-none focus:border-emerald-600"
          >
            <option value="active">Active only</option>
            <option value="archived">Archived only</option>
            <option value="all">All statuses</option>
          </select>

          <select
            aria-label="Sort products"
            value={`${filters.sortBy}:${filters.sortOrder}`}
            onChange={(e) => {
              const [sortBy, sortOrder] = e.target.value.split(':');
              setFilters((p) => ({ ...p, sortBy, sortOrder, page: 1 }));
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:outline-none focus:border-emerald-600"
          >
            <option value="name:asc">Name (A–Z)</option>
            <option value="name:desc">Name (Z–A)</option>
            <option value="sellingPricePaise:asc">Price (Low–High)</option>
            <option value="sellingPricePaise:desc">Price (High–Low)</option>
            <option value="sku:asc">SKU (A–Z)</option>
            <option value="createdAt:desc">Newest first</option>
          </select>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-500">Shelf life:</span>
          {[
            { label: 'All', value: '' },
            { label: 'Perishable', value: 'true' },
            { label: 'Non-perishable', value: 'false' },
          ].map((opt) => (
            <button
              key={opt.label}
              type="button"
              onClick={() => setFilters((p) => ({ ...p, perishable: opt.value, page: 1 }))}
              className={`px-2.5 py-1 rounded-full border font-medium transition-colors cursor-pointer ${
                filters.perishable === opt.value
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </Card>

      {error && <ErrorBanner message={error} onRetry={loadProducts} />}

      {/* Table */}
      <Card bodyClassName="p-0 overflow-hidden">
        {loading ? (
          <div className="p-6">
            <LoadingState label="Loading products..." />
          </div>
        ) : items.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Package}
              title="No products found"
              description={
                filters.search || filters.category || filters.status !== 'active'
                  ? 'Try adjusting your search or filter criteria.'
                  : 'Add your first product to start building your store catalog.'
              }
              action={
                canManageCatalog && !filters.search && filters.status === 'active' ? (
                  <button
                    type="button"
                    onClick={() => setModal({ open: true, mode: 'create', product: null })}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-700 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Product
                  </button>
                ) : null
              }
            />
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-medium">Product</th>
                    <th className="px-4 py-3 font-medium">SKU / Barcode</th>
                    <th className="px-4 py-3 font-medium">Category</th>
                    <th className="px-4 py-3 font-medium text-right">MRP / Sell</th>
                    <th className="px-4 py-3 font-medium">Supplier</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    {canManageCatalog && (
                      <th className="px-4 py-3 font-medium text-right">Actions</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.map((product) => (
                    <tr key={product.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">{product.name}</p>
                        <p className="text-xs text-slate-500">
                          {product.brand || 'Unbranded'} • Unit: {product.unit} • Reorder:{' '}
                          {product.reorderLevel}
                        </p>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className="font-mono text-xs text-slate-800">{product.sku}</p>
                        <p className="font-mono text-[11px] text-slate-500">
                          {product.barcode || 'No barcode'}
                        </p>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className="text-slate-700">{product.category}</p>
                        {product.isPerishable && (
                          <span className="text-[11px] text-amber-700 font-medium">Perishable</span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-right">
                        <p className="font-medium text-slate-900">
                          {formatPaiseToInr(product.sellingPricePaise)}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          MRP {formatPaiseToInr(product.mrpPaise)}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        {product.defaultSupplierName ? (
                          <span className="text-xs text-slate-700">
                            {product.defaultSupplierName}
                            {product.defaultSupplierIsActive === false && (
                              <span className="text-slate-400"> (archived)</span>
                            )}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <StatusBadge variant={product.isActive ? 'success' : 'neutral'} dot>
                          {product.isActive ? 'Active' : 'Archived'}
                        </StatusBadge>
                      </td>
                      {canManageCatalog && (
                        <td className="px-4 py-3 whitespace-nowrap text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setModal({ open: true, mode: 'edit', product })
                              }
                              title="Edit product"
                              className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={actionBusyId === product.id}
                              onClick={() => handleToggleArchive(product)}
                              title={product.isActive ? 'Archive product' : 'Restore product'}
                              className={`p-1.5 rounded-lg border disabled:opacity-50 cursor-pointer ${
                                product.isActive
                                  ? 'border-slate-200 text-slate-600 hover:bg-amber-50 hover:text-amber-700 hover:border-amber-200'
                                  : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                              }`}
                            >
                              {product.isActive ? (
                                <Archive className="h-3.5 w-3.5" />
                              ) : (
                                <RotateCcw className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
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

      <ProductFormModal
        open={modal.open}
        mode={modal.mode}
        initialProduct={modal.product}
        suppliers={activeSuppliers}
        onClose={() => setModal({ open: false, mode: 'create', product: null })}
        onSubmit={handleSaveProduct}
      />

      <CameraBarcodeScannerModal
        open={cameraOpen}
        title="Scan Barcode to Search Catalog"
        subtitle="Find an existing product by barcode or SKU."
        keepOpenOnScan={false}
        onClose={() => setCameraOpen(false)}
        onScanCode={async (code) => {
          const data = await fetchProducts({ search: code, status: 'all', limit: 10 });
          const match = (data.items || []).find(
            (p) =>
              (p.barcode && p.barcode.toLowerCase() === code.toLowerCase()) ||
              p.sku.toLowerCase() === code.toLowerCase()
          );
          if (!match) {
            return {
              ok: false,
              message: `No registered product found for barcode "${code}".`,
            };
          }
          setSearchInput(code);
          setFilters((prev) => ({ ...prev, search: code, status: 'all', page: 1 }));
          return { ok: true, message: `Found "${match.name}" (${match.sku}).` };
        }}
      />
    </div>
  );
}
