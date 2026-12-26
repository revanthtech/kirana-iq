import { useEffect, useState, useCallback } from 'react';
import {
  Plus,
  Search,
  Truck,
  Edit2,
  Archive,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  Phone,
  Mail,
} from 'lucide-react';
import Card from '../components/ui/Card.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import StatusBadge from '../components/ui/StatusBadge.jsx';
import { LoadingState, ErrorBanner } from '../components/ui/Feedback.jsx';
import SupplierFormModal from '../components/suppliers/SupplierFormModal.jsx';
import {
  fetchSuppliers,
  createSupplier,
  updateSupplier,
  archiveSupplier,
  restoreSupplier,
} from '../services/apiClient.js';
import { useAuth } from '../context/AuthContext.jsx';

export default function SuppliersPage() {
  const { canManageCatalog } = useAuth();

  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 15, total: 0, totalPages: 1 });
  const [searchInput, setSearchInput] = useState('');
  const [filters, setFilters] = useState({
    search: '',
    status: 'active',
    page: 1,
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modal, setModal] = useState({ open: false, mode: 'create', supplier: null });
  const [actionBusyId, setActionBusyId] = useState(null);

  const loadSuppliers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchSuppliers({ ...filters, limit: 15 });
      setItems(data.items);
      setPagination(data.pagination);
    } catch (err) {
      setError(err.message || 'Failed to load suppliers.');
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    loadSuppliers();
  }, [loadSuppliers]);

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

  const handleSaveSupplier = async (payload) => {
    if (modal.mode === 'edit' && modal.supplier) {
      await updateSupplier(modal.supplier.id, payload);
    } else {
      await createSupplier(payload);
    }
    await loadSuppliers();
  };

  const handleToggleArchive = async (supplier) => {
    setActionBusyId(supplier.id);
    setError('');
    try {
      if (supplier.isActive) {
        await archiveSupplier(supplier.id);
      } else {
        await restoreSupplier(supplier.id);
      }
      await loadSuppliers();
    } catch (err) {
      setError(err.message || 'Action failed.');
    } finally {
      setActionBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Suppliers Directory</h2>
          <p className="text-sm text-slate-500 mt-0.5">
            {pagination.total} {pagination.total === 1 ? 'supplier' : 'suppliers'} matching current
            filters.
          </p>
        </div>
        {canManageCatalog ? (
          <button
            type="button"
            onClick={() => setModal({ open: true, mode: 'create', supplier: null })}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 transition-colors cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Add Supplier
          </button>
        ) : (
          <StatusBadge variant="neutral">Read-only role</StatusBadge>
        )}
      </div>

      <Card bodyClassName="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="relative sm:col-span-2">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search supplier name, phone, or email..."
              className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
            />
          </div>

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
        </div>
      </Card>

      {error && <ErrorBanner message={error} onRetry={loadSuppliers} />}

      <Card bodyClassName="p-0 overflow-hidden">
        {loading ? (
          <div className="p-6">
            <LoadingState label="Loading suppliers..." />
          </div>
        ) : items.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Truck}
              title="No suppliers found"
              description={
                filters.search || filters.status !== 'active'
                  ? 'Try adjusting your search or filter.'
                  : 'Add distributors to track delivery lead times and link products.'
              }
              action={
                canManageCatalog && !filters.search && filters.status === 'active' ? (
                  <button
                    type="button"
                    onClick={() => setModal({ open: true, mode: 'create', supplier: null })}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-700 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Supplier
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
                    <th className="px-4 py-3 font-medium">Supplier</th>
                    <th className="px-4 py-3 font-medium">Contact</th>
                    <th className="px-4 py-3 font-medium whitespace-nowrap">Lead Time</th>
                    <th className="px-4 py-3 font-medium whitespace-nowrap">Linked Products</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    {canManageCatalog && (
                      <th className="px-4 py-3 font-medium text-right">Actions</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.map((supplier) => (
                    <tr key={supplier.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">{supplier.name}</p>
                        {supplier.notes && (
                          <p className="text-xs text-slate-500 line-clamp-1 max-w-xs">
                            {supplier.notes}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="space-y-0.5 text-xs text-slate-600">
                          {supplier.phone ? (
                            <p className="flex items-center gap-1.5">
                              <Phone className="h-3 w-3 text-slate-400" />
                              {supplier.phone}
                            </p>
                          ) : null}
                          {supplier.email ? (
                            <p className="flex items-center gap-1.5">
                              <Mail className="h-3 w-3 text-slate-400" />
                              {supplier.email}
                            </p>
                          ) : null}
                          {!supplier.phone && !supplier.email && (
                            <span className="text-slate-400">—</span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-slate-700">
                        {supplier.leadTimeDays} {supplier.leadTimeDays === 1 ? 'day' : 'days'}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="text-xs font-medium text-slate-800">
                          {supplier.linkedActiveProductsCount} active
                        </span>
                        {supplier.linkedProductsCount !== supplier.linkedActiveProductsCount && (
                          <span className="text-[11px] text-slate-500 ml-1">
                            ({supplier.linkedProductsCount} total)
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <StatusBadge variant={supplier.isActive ? 'success' : 'neutral'} dot>
                          {supplier.isActive ? 'Active' : 'Archived'}
                        </StatusBadge>
                      </td>
                      {canManageCatalog && (
                        <td className="px-4 py-3 whitespace-nowrap text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setModal({ open: true, mode: 'edit', supplier })
                              }
                              title="Edit supplier"
                              className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={actionBusyId === supplier.id}
                              onClick={() => handleToggleArchive(supplier)}
                              title={supplier.isActive ? 'Archive supplier' : 'Restore supplier'}
                              className={`p-1.5 rounded-lg border disabled:opacity-50 cursor-pointer ${
                                supplier.isActive
                                  ? 'border-slate-200 text-slate-600 hover:bg-amber-50 hover:text-amber-700 hover:border-amber-200'
                                  : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                              }`}
                            >
                              {supplier.isActive ? (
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

      <SupplierFormModal
        open={modal.open}
        mode={modal.mode}
        initialSupplier={modal.supplier}
        onClose={() => setModal({ open: false, mode: 'create', supplier: null })}
        onSubmit={handleSaveSupplier}
      />
    </div>
  );
}
