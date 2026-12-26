import { useEffect, useState, useCallback } from 'react';
import { Search, ReceiptText, Eye, ChevronLeft, ChevronRight } from 'lucide-react';
import Card from '../ui/Card.jsx';
import EmptyState from '../ui/EmptyState.jsx';
import StatusBadge from '../ui/StatusBadge.jsx';
import { LoadingState, ErrorBanner } from '../ui/Feedback.jsx';
import ReceiptModal from './ReceiptModal.jsx';
import { fetchSales, fetchSaleById } from '../../services/apiClient.js';
import { formatPaiseToInr } from '../../utils/currency.js';

export default function SalesHistoryTab({ store, refreshSignal = 0 }) {
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 15, total: 0, totalPages: 1 });
  const [searchInput, setSearchInput] = useState('');
  const [filters, setFilters] = useState({
    search: '',
    paymentMethod: '',
    dateFrom: '',
    dateTo: '',
    page: 1,
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState({ open: false, loading: false, data: null });

  const loadSales = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchSales({ ...filters, limit: 15 });
      setItems(data.items);
      setPagination(data.pagination);
    } catch (err) {
      setError(err.message || 'Failed to load sales history.');
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    loadSales();
  }, [loadSales, refreshSignal]);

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

  const openBillDetail = async (saleId) => {
    setReceipt({ open: false, loading: true, data: null });
    try {
      const data = await fetchSaleById(saleId);
      setReceipt({ open: true, loading: false, data });
    } catch (err) {
      setError(err.message || 'Could not load bill details.');
      setReceipt({ open: false, loading: false, data: null });
    }
  };

  return (
    <div className="space-y-4">
      <Card bodyClassName="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search bill number..."
              className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-600"
            />
          </div>

          <select
            aria-label="Filter by payment method"
            value={filters.paymentMethod}
            onChange={(e) =>
              setFilters((p) => ({ ...p, paymentMethod: e.target.value, page: 1 }))
            }
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:outline-none focus:border-emerald-600"
          >
            <option value="">All payment methods</option>
            <option value="upi">UPI</option>
            <option value="cash">Cash</option>
            <option value="card">Card</option>
            <option value="credit">Credit</option>
          </select>

          <input
            type="date"
            aria-label="From date"
            value={filters.dateFrom}
            onChange={(e) => setFilters((p) => ({ ...p, dateFrom: e.target.value, page: 1 }))}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:outline-none focus:border-emerald-600"
          />

          <input
            type="date"
            aria-label="To date"
            value={filters.dateTo}
            onChange={(e) => setFilters((p) => ({ ...p, dateTo: e.target.value, page: 1 }))}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:outline-none focus:border-emerald-600"
          />
        </div>
      </Card>

      {error && <ErrorBanner message={error} onRetry={loadSales} />}

      <Card bodyClassName="p-0 overflow-hidden">
        {loading ? (
          <div className="p-6">
            <LoadingState label="Loading sales history..." />
          </div>
        ) : items.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={ReceiptText}
              title="No bills found"
              description="Complete a checkout in the POS tab or adjust your search/date filters."
            />
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-medium">Bill Number</th>
                    <th className="px-4 py-3 font-medium whitespace-nowrap">Date & Time</th>
                    <th className="px-4 py-3 font-medium">Payment</th>
                    <th className="px-4 py-3 font-medium text-right whitespace-nowrap">Allocations</th>
                    <th className="px-4 py-3 font-medium text-right whitespace-nowrap">Total</th>
                    <th className="px-4 py-3 font-medium">Cashier</th>
                    <th className="px-4 py-3 font-medium text-right">Receipt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.map((sale) => (
                    <tr key={sale.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className="font-mono text-xs font-medium text-slate-900">
                          {sale.billNumber}
                        </p>
                        {sale.isDemo && (
                          <span className="text-[10px] uppercase tracking-wide font-medium text-amber-700">
                            Demo
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-xs text-slate-600">
                        {sale.soldAt.replace('T', ' ').slice(0, 16)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <StatusBadge variant="neutral">
                          <span className="uppercase">{sale.paymentMethod}</span>
                        </StatusBadge>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap text-xs text-slate-700">
                        {sale.itemLineCount} batch lines
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap font-semibold text-slate-900">
                        {formatPaiseToInr(sale.totalPaise)}
                        {sale.discountPaise > 0 && (
                          <span className="block text-[10px] font-normal text-slate-500">
                            Disc: -{formatPaiseToInr(sale.discountPaise)}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-xs text-slate-600">
                        {sale.cashierName || 'Staff'}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-right">
                        <button
                          type="button"
                          onClick={() => openBillDetail(sale.id)}
                          disabled={receipt.loading}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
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

      <ReceiptModal
        open={receipt.open}
        saleData={receipt.data}
        store={store}
        title="Bill Details & Batch Allocation"
        onClose={() => setReceipt({ open: false, loading: false, data: null })}
      />
    </div>
  );
}
