import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Bell,
  RefreshCw,
  AlertTriangle,
  Check,
  Tag,
  ShoppingCart,
  Trash2,
  XCircle,
  Plus,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  History,
  Send,
} from 'lucide-react';
import Card from '../components/ui/Card.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import StatusBadge from '../components/ui/StatusBadge.jsx';
import { LoadingState, ErrorBanner } from '../components/ui/Feedback.jsx';
import LogStockoutModal from '../components/alerts/LogStockoutModal.jsx';
import ApplyDiscountModal from '../components/alerts/ApplyDiscountModal.jsx';
import {
  fetchAlerts,
  fetchAlertById,
  refreshAlerts,
  recordAlertAction,
  fetchStockouts,
  createStockout,
  fetchIntelligenceOverview,
} from '../services/apiClient.js';
import { formatPaiseToInr } from '../utils/currency.js';
import { useAuth } from '../context/AuthContext.jsx';

const SEVERITY_VARIANT = {
  critical: 'danger',
  high: 'warning',
  medium: 'info',
  low: 'neutral',
};

const ALERT_TYPE_LABELS = {
  expiry_risk: 'Expiry Risk',
  expired_stock: 'Expired Stock',
  low_stock: 'Low Stock',
  stockout_risk: 'Stockout Risk',
  reorder_recommendation: 'Reorder',
  overstock: 'Overstock',
};

const ACTION_TYPE_LABELS = {
  acknowledged: 'Acknowledged',
  marked_discount: 'Marked Discounted',
  created_purchase_order: 'Marked Ordered',
  wrote_off_expired: 'Marked Written Off',
  dismissed: 'Dismissed',
  snoozed: 'Snoozed',
  note_added: 'Note',
};

const STOCKOUT_TYPE_LABELS = {
  customer_request: 'Customer Request',
  shelf_empty: 'Shelf Empty',
  partial_fulfillment: 'Partial Fulfillment',
};

export default function AlertsPage() {
  const { canManageCatalog } = useAuth();
  const [activeTab, setActiveTab] = useState('alerts'); // 'alerts' | 'stockouts'

  const [overview, setOverview] = useState(null);
  const [alerts, setAlerts] = useState([]);
  const [alertPagination, setAlertPagination] = useState({ page: 1, total: 0, totalPages: 1 });
  const [alertFilters, setAlertFilters] = useState({
    status: 'open_and_ack',
    severity: '',
    alertType: '',
    page: 1,
  });
  const [alertsLoading, setAlertsLoading] = useState(true);
  const [alertsError, setAlertsError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [refreshMsg, setRefreshMsg] = useState('');
  const [busyAlertId, setBusyAlertId] = useState(null);

  // Action history & notes state keyed by alertId
  const [expandedAlertId, setExpandedAlertId] = useState(null);
  const [historyByAlert, setHistoryByAlert] = useState({});
  const [historyLoadingId, setHistoryLoadingId] = useState(null);
  const [noteDraftByAlert, setNoteDraftByAlert] = useState({});

  // Stockouts tab & Apply Discount modal
  const [discountModalAlert, setDiscountModalAlert] = useState(null);
  const [stockouts, setStockouts] = useState([]);
  const [soPagination, setSoPagination] = useState({ page: 1, total: 0, totalPages: 1 });
  const [soFilters, setSoFilters] = useState({ eventType: '', page: 1 });
  const [soLoading, setSoLoading] = useState(false);
  const [soError, setSoError] = useState('');
  const [soModalOpen, setSoModalOpen] = useState(false);

  const loadOverview = useCallback(async () => {
    try {
      const data = await fetchIntelligenceOverview({ lookbackDays: 30, expiryHorizonDays: 14 });
      setOverview(data);
    } catch {
      // Non-blocking summary
    }
  }, []);

  const loadAlerts = useCallback(async () => {
    setAlertsLoading(true);
    setAlertsError('');
    try {
      const data = await fetchAlerts({ ...alertFilters, limit: 15 });
      setAlerts(data.items);
      setAlertPagination(data.pagination);
    } catch (err) {
      setAlertsError(err.message || 'Failed to load alerts.');
    } finally {
      setAlertsLoading(false);
    }
  }, [alertFilters]);

  const loadStockouts = useCallback(async () => {
    setSoLoading(true);
    setSoError('');
    try {
      const data = await fetchStockouts({ ...soFilters, limit: 15 });
      setStockouts(data.items);
      setSoPagination(data.pagination);
    } catch (err) {
      setSoError(err.message || 'Failed to load stockout events.');
    } finally {
      setSoLoading(false);
    }
  }, [soFilters]);

  useEffect(() => {
    loadOverview();
    loadAlerts();
  }, [loadOverview, loadAlerts]);

  useEffect(() => {
    if (activeTab === 'stockouts') loadStockouts();
  }, [activeTab, loadStockouts]);

  const loadAlertHistory = async (alertId) => {
    setHistoryLoadingId(alertId);
    try {
      const detail = await fetchAlertById(alertId);
      setHistoryByAlert((prev) => ({ ...prev, [alertId]: detail.actions || [] }));
    } catch (err) {
      setAlertsError(err.message || 'Could not load action history.');
    } finally {
      setHistoryLoadingId(null);
    }
  };

  const toggleHistory = async (alertId) => {
    if (expandedAlertId === alertId) {
      setExpandedAlertId(null);
      return;
    }
    setExpandedAlertId(alertId);
    await loadAlertHistory(alertId);
  };

  const handleRefreshEngine = async () => {
    setRefreshing(true);
    setRefreshMsg('');
    setAlertsError('');
    try {
      const res = await refreshAlerts({ lookbackDays: 30, expiryHorizonDays: 14 });
      setRefreshMsg(
        `Intelligence refreshed: ${res.createdCount} new, ${res.updatedCount} updated, ${res.autoResolvedCount} auto-resolved, ${res.suppressedCount} suppressed.`
      );
      await Promise.all([loadAlerts(), loadOverview()]);
      if (expandedAlertId) await loadAlertHistory(expandedAlertId);
    } catch (err) {
      setAlertsError(err.message || 'Failed to refresh intelligence alerts.');
    } finally {
      setRefreshing(false);
    }
  };

  const handleAction = async (alertId, actionType, notes = undefined) => {
    setBusyAlertId(alertId);
    setAlertsError('');
    try {
      const res = await recordAlertAction(alertId, { actionType, notes });
      setHistoryByAlert((prev) => ({ ...prev, [alertId]: res.actions || [] }));
      if (actionType === 'note_added') {
        setNoteDraftByAlert((prev) => ({ ...prev, [alertId]: '' }));
      }
      await loadAlerts();
    } catch (err) {
      setAlertsError(err.message || 'Could not record action.');
    } finally {
      setBusyAlertId(null);
    }
  };

  const handleApplyDiscountAction = async (alertId, payload) => {
    setBusyAlertId(alertId);
    setAlertsError('');
    try {
      const res = await recordAlertAction(alertId, payload);
      setHistoryByAlert((prev) => ({ ...prev, [alertId]: res.actions || [] }));
      if (payload.applyDiscount) {
        setRefreshMsg(
          `Clearance discount applied: selling price updated to ${formatPaiseToInr(res.product?.sellingPricePaise)} across Products, POS, and Expiry Intelligence.`
        );
      } else {
        setRefreshMsg('Offline discount recorded in alert history (catalog price unchanged).');
      }
      await Promise.all([loadAlerts(), loadOverview()]);
    } catch (err) {
      throw err;
    } finally {
      setBusyAlertId(null);
    }
  };

  const handleLogStockout = async (payload) => {
    await createStockout(payload);
    await Promise.all([loadStockouts(), loadOverview()]);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Alerts & Missed Demand</h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Actionable alerts ranked by severity and estimated ₹ capital impact, with separate
            stockout tracking.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/purchases?tab=reorder"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <ShoppingCart className="h-3.5 w-3.5" />
            Smart Reorder
            {overview?.summary?.reorderSuggestionCount > 0 && (
              <span className="rounded-full bg-emerald-100 text-emerald-800 px-1.5 py-0.5 text-[10px] font-semibold">
                {overview.summary.reorderSuggestionCount}
              </span>
            )}
            <ArrowRight className="h-3 w-3 text-slate-400" />
          </Link>
          <button
            type="button"
            onClick={() => setSoModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Log Stockout
          </button>
          {canManageCatalog && (
            <button
              type="button"
              disabled={refreshing}
              onClick={handleRefreshEngine}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              {refreshing ? 'Analyzing...' : 'Refresh Alerts'}
            </button>
          )}
        </div>
      </div>

      {/* Capital-at-Risk Summary Strip */}
      {overview && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs font-medium text-slate-500">Capital at Expiry Risk (14d)</p>
            <p className="text-2xl font-semibold text-amber-700 mt-1">
              {formatPaiseToInr(overview.summary.totalCapitalAtRiskPaise)}
            </p>
            <p className="text-xs text-slate-500 mt-0.5">
              {overview.summary.expiryRiskBatchCount} at-risk batches (FEFO)
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs font-medium text-slate-500">Already Expired (Cost)</p>
            <p className="text-2xl font-semibold text-rose-700 mt-1">
              {formatPaiseToInr(overview.summary.totalExpiredValuePaise)}
            </p>
            <p className="text-xs text-slate-500 mt-0.5">
              {overview.summary.expiredBatchCount} expired batches
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs font-medium text-slate-500">Cash Tied in Overstock</p>
            <p className="text-2xl font-semibold text-slate-900 mt-1">
              {formatPaiseToInr(overview.summary.totalOverstockValuePaise)}
            </p>
            <p className="text-xs text-slate-500 mt-0.5">
              {overview.summary.overstockProductCount} slow-moving SKUs
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs font-medium text-slate-500">Missed Demand (30d)</p>
            <p className="text-2xl font-semibold text-slate-900 mt-1">
              {overview.summary.confirmedMissedDemandQty}
              <span className="text-xs font-normal text-slate-500 ml-1">confirmed units</span>
            </p>
            <p className="text-xs text-slate-500 mt-0.5">
              {overview.summary.quantifiedRequestCount} request(s) •{' '}
              {overview.summary.shelfEmptyObservationCount} shelf-empty obs
            </p>
          </div>
        </div>
      )}

      {refreshMsg && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
          {refreshMsg}
        </div>
      )}

      {/* Tabs */}
      <div className="border-b border-slate-200 flex gap-6">
        <button
          type="button"
          onClick={() => setActiveTab('alerts')}
          className={`pb-3 inline-flex items-center gap-2 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
            activeTab === 'alerts'
              ? 'border-emerald-600 text-emerald-700'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Bell className="h-4 w-4" />
          Action Alerts
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('stockouts')}
          className={`pb-3 inline-flex items-center gap-2 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
            activeTab === 'stockouts'
              ? 'border-emerald-600 text-emerald-700'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <AlertTriangle className="h-4 w-4" />
          Missed Demand (Stockouts)
        </button>
      </div>

      {/* Action Alerts Tab */}
      {activeTab === 'alerts' && (
        <div className="space-y-4">
          <Card bodyClassName="p-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <select
                value={alertFilters.status}
                onChange={(e) => setAlertFilters((p) => ({ ...p, status: e.target.value, page: 1 }))}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:outline-none focus:border-emerald-600"
              >
                <option value="open_and_ack">Open & Acknowledged</option>
                <option value="open">Open only</option>
                <option value="acknowledged">Acknowledged</option>
                <option value="resolved">Resolved</option>
                <option value="dismissed">Dismissed</option>
                <option value="all">All statuses</option>
              </select>

              <select
                value={alertFilters.severity}
                onChange={(e) =>
                  setAlertFilters((p) => ({ ...p, severity: e.target.value, page: 1 }))
                }
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:outline-none focus:border-emerald-600"
              >
                <option value="">All severities</option>
                <option value="critical">Critical</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>

              <select
                value={alertFilters.alertType}
                onChange={(e) =>
                  setAlertFilters((p) => ({ ...p, alertType: e.target.value, page: 1 }))
                }
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:outline-none focus:border-emerald-600"
              >
                <option value="">All alert types</option>
                {Object.entries(ALERT_TYPE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
          </Card>

          {alertsError && <ErrorBanner message={alertsError} onRetry={loadAlerts} />}

          {alertsLoading ? (
            <Card>
              <LoadingState label="Loading alerts..." />
            </Card>
          ) : alerts.length === 0 ? (
            <Card>
              <EmptyState
                icon={Bell}
                title="No alerts match current filters"
                description="Click Refresh Alerts to evaluate expiry risk, low stock, overstock, and reorder needs using your latest sales and inventory data."
              />
            </Card>
          ) : (
            <div className="space-y-3">
              {alerts.map((alert) => {
                const snap = alert.metricsSnapshot;
                const capitalPaise = snap?.capitalAtRiskPaise;
                const isClosed = alert.status === 'resolved' || alert.status === 'dismissed';
                const isExpanded = expandedAlertId === alert.id;
                const history = historyByAlert[alert.id] || [];
                const noteDraft = noteDraftByAlert[alert.id] || '';

                return (
                  <Card key={alert.id} bodyClassName="p-4 sm:p-5 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 mb-1">
                          <StatusBadge variant={SEVERITY_VARIANT[alert.severity] || 'neutral'} dot>
                            {alert.severity}
                          </StatusBadge>
                          <StatusBadge variant="neutral">
                            {ALERT_TYPE_LABELS[alert.alertType] || alert.alertType}
                          </StatusBadge>
                          <StatusBadge
                            variant={alert.status === 'resolved' ? 'success' : 'neutral'}
                          >
                            {alert.status}
                          </StatusBadge>
                          {snap?.hasInsufficientHistory && (
                            <StatusBadge variant="warning">Insufficient history</StatusBadge>
                          )}
                          {snap?.productIsActive === false && (
                            <StatusBadge variant="neutral">Archived SKU</StatusBadge>
                          )}
                          {snap?.discountApplied?.applied === true && (
                            <StatusBadge variant="success">
                              Price updated: {formatPaiseToInr(snap.discountApplied.previousPricePaise)}{' '}
                              → {formatPaiseToInr(snap.discountApplied.newPricePaise)}
                            </StatusBadge>
                          )}
                          {snap?.discountApplied?.applied === false && (
                            <StatusBadge variant="neutral">Offline discount recorded</StatusBadge>
                          )}
                          {alert.isDemo && (
                            <span className="text-[10px] font-medium uppercase text-amber-700">
                              Demo
                            </span>
                          )}
                        </div>
                        <h3 className="text-sm font-semibold text-slate-900">{alert.title}</h3>
                      </div>

                      {typeof capitalPaise === 'number' && capitalPaise > 0 && (
                        <div className="text-right flex-shrink-0">
                          <p className="text-[10px] uppercase tracking-wider text-slate-400">
                            Est. Capital Impact
                          </p>
                          <p className="text-sm font-bold text-slate-900">
                            {formatPaiseToInr(capitalPaise)}
                          </p>
                        </div>
                      )}
                    </div>

                    <div className="rounded-lg bg-emerald-50/60 border border-emerald-100 px-3.5 py-2 text-xs text-emerald-900">
                      <strong>Recommended action:</strong> {alert.recommendedAction}
                    </div>

                    <p className="text-xs text-slate-600 leading-relaxed">{alert.explanation}</p>

                    <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {!isClosed && alert.status === 'open' && (
                          <button
                            type="button"
                            disabled={busyAlertId === alert.id}
                            onClick={() => handleAction(alert.id, 'acknowledged')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            <Check className="h-3.5 w-3.5" />
                            Acknowledge
                          </button>
                        )}
                        {!isClosed && canManageCatalog && alert.alertType === 'expiry_risk' && (
                          <button
                            type="button"
                            disabled={busyAlertId === alert.id}
                            onClick={() => setDiscountModalAlert(alert)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-xs font-medium text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                          >
                            <Tag className="h-3.5 w-3.5" />
                            Apply / Record Discount
                          </button>
                        )}
                        {!isClosed &&
                          canManageCatalog &&
                          ['low_stock', 'stockout_risk', 'reorder_recommendation'].includes(
                            alert.alertType
                          ) && (
                            <button
                              type="button"
                              disabled={busyAlertId === alert.id}
                              onClick={() => handleAction(alert.id, 'created_purchase_order')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-xs font-medium text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                            >
                              <ShoppingCart className="h-3.5 w-3.5" />
                              Mark Ordered
                            </button>
                          )}
                        {!isClosed && canManageCatalog && alert.alertType === 'expired_stock' && (
                          <button
                            type="button"
                            disabled={busyAlertId === alert.id}
                            onClick={() => handleAction(alert.id, 'wrote_off_expired')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-200 bg-amber-50 text-xs font-medium text-amber-800 hover:bg-amber-100 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Mark Written Off
                          </button>
                        )}
                        {!isClosed && canManageCatalog && (
                          <button
                            type="button"
                            disabled={busyAlertId === alert.id}
                            onClick={() => handleAction(alert.id, 'dismissed')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-500 hover:bg-slate-100 cursor-pointer"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Dismiss
                          </button>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => toggleHistory(alert.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                      >
                        <History className="h-3.5 w-3.5" />
                        History ({alert.actionCount})
                        {isExpanded ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>

                    {isExpanded && (
                      <div className="pt-3 border-t border-slate-100 space-y-3 bg-slate-50/60 -mx-4 -mb-4 sm:-mx-5 sm:-mb-5 px-4 sm:px-5 pb-4 rounded-b-xl">
                        <div className="flex gap-2">
                          <input
                            type="text"
                            maxLength={500}
                            value={noteDraft}
                            onChange={(e) =>
                              setNoteDraftByAlert((prev) => ({
                                ...prev,
                                [alert.id]: e.target.value,
                              }))
                            }
                            placeholder="Add an audit note for this alert..."
                            className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800 focus:outline-none focus:border-emerald-600"
                          />
                          <button
                            type="button"
                            disabled={!noteDraft.trim() || busyAlertId === alert.id}
                            onClick={() => handleAction(alert.id, 'note_added', noteDraft.trim())}
                            className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-900 disabled:opacity-40 cursor-pointer"
                          >
                            <Send className="h-3 w-3" />
                            Save Note
                          </button>
                        </div>

                        {historyLoadingId === alert.id ? (
                          <p className="text-xs text-slate-500">Loading action history...</p>
                        ) : history.length === 0 ? (
                          <p className="text-xs text-slate-500">No actions recorded yet.</p>
                        ) : (
                          <ul className="space-y-2">
                            {history.map((act) => (
                              <li
                                key={act.id}
                                className="rounded-lg bg-white border border-slate-200 px-3 py-2 text-xs"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="font-medium text-slate-900">
                                    {ACTION_TYPE_LABELS[act.actionType] || act.actionType}
                                  </span>
                                  <span className="text-[11px] text-slate-400">
                                    {act.actedByName || 'System'} •{' '}
                                    {act.createdAt.replace('T', ' ').slice(0, 16)}
                                  </span>
                                </div>
                                {act.notes && (
                                  <p className="text-slate-600 mt-1 leading-relaxed">{act.notes}</p>
                                )}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </Card>
                );
              })}

              <div className="flex items-center justify-between text-xs text-slate-600 pt-1">
                <span>
                  Page {alertPagination.page} of {alertPagination.totalPages} ({alertPagination.total}{' '}
                  total)
                </span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={alertPagination.page <= 1}
                    onClick={() => setAlertFilters((p) => ({ ...p, page: p.page - 1 }))}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    Prev
                  </button>
                  <button
                    type="button"
                    disabled={alertPagination.page >= alertPagination.totalPages}
                    onClick={() => setAlertFilters((p) => ({ ...p, page: p.page + 1 }))}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white disabled:opacity-40 cursor-pointer"
                  >
                    Next
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Stockouts Tab */}
      {activeTab === 'stockouts' && (
        <div className="space-y-4">
          <Card bodyClassName="p-4 flex flex-wrap items-center justify-between gap-3">
            <select
              value={soFilters.eventType}
              onChange={(e) => setSoFilters((p) => ({ ...p, eventType: e.target.value, page: 1 }))}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:outline-none focus:border-emerald-600"
            >
              <option value="">All observation types</option>
              {Object.entries(STOCKOUT_TYPE_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <p className="text-xs text-slate-500">
              Strictly separate from sales revenue. Shelf-empty sightings never fabricate demand
              units.
            </p>
          </Card>

          {soError && <ErrorBanner message={soError} onRetry={loadStockouts} />}

          <Card bodyClassName="p-0 overflow-hidden">
            {soLoading ? (
              <div className="p-6">
                <LoadingState label="Loading missed-demand events..." />
              </div>
            ) : stockouts.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={AlertTriangle}
                  title="No stockout events logged"
                  description="Record customer requests or empty-shelf sightings to improve stock visibility separately from sales."
                />
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-4 py-3 font-medium">Observed At</th>
                        <th className="px-4 py-3 font-medium">Product</th>
                        <th className="px-4 py-3 font-medium">Type</th>
                        <th className="px-4 py-3 font-medium text-right">Requested / Fulfilled</th>
                        <th className="px-4 py-3 font-medium">Notes</th>
                        <th className="px-4 py-3 font-medium">Logged By</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {stockouts.map((ev) => (
                        <tr key={ev.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                            {ev.observedAt.replace('T', ' ').slice(0, 16)}
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-medium text-slate-900">{ev.productName}</p>
                            <p className="font-mono text-[11px] text-slate-500">{ev.productSku}</p>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <StatusBadge variant="warning">
                              {STOCKOUT_TYPE_LABELS[ev.eventType] || ev.eventType}
                            </StatusBadge>
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap text-slate-800">
                            {ev.requestedQty === null
                              ? 'Unquantified'
                              : `${ev.requestedQty} / ${ev.fulfilledQty} ${ev.productUnit}`}
                          </td>
                          <td className="px-4 py-3 text-slate-600 max-w-xs truncate">
                            {ev.notes || '—'}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                            {ev.loggedByName || 'Staff'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
                  <span>
                    Page {soPagination.page} of {soPagination.totalPages} ({soPagination.total}{' '}
                    total)
                  </span>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      disabled={soPagination.page <= 1}
                      onClick={() => setSoFilters((p) => ({ ...p, page: p.page - 1 }))}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white disabled:opacity-40 cursor-pointer"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      Prev
                    </button>
                    <button
                      type="button"
                      disabled={soPagination.page >= soPagination.totalPages}
                      onClick={() => setSoFilters((p) => ({ ...p, page: p.page + 1 }))}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white disabled:opacity-40 cursor-pointer"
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

      <LogStockoutModal
        open={soModalOpen}
        onClose={() => setSoModalOpen(false)}
        onSubmit={handleLogStockout}
      />

      <ApplyDiscountModal
        open={Boolean(discountModalAlert)}
        alert={discountModalAlert}
        onClose={() => setDiscountModalAlert(null)}
        onConfirm={handleApplyDiscountAction}
      />
    </div>
  );
}
