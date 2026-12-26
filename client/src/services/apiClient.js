const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(status, code, message, details = undefined) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let unauthorizedHandler = null;

export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = handler;
}

function buildQueryString(params = {}) {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      searchParams.set(key, String(value));
    }
  }
  const qs = searchParams.toString();
  return qs ? `?${qs}` : '';
}

export async function apiRequest(path, { method = 'GET', body, signal, skipAuthRedirect = false } = {}) {
  const headers = { Accept: 'application/json' };
  const options = {
    method,
    headers,
    credentials: 'include',
    signal,
  };

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, options);
  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await response.json() : null;

  if (!response.ok) {
    const errPayload = data?.error || {};
    const apiError = new ApiError(
      response.status,
      errPayload.code || 'REQUEST_FAILED',
      errPayload.message || `Request failed with status ${response.status}`,
      errPayload.details
    );

    if (response.status === 401 && !skipAuthRedirect && typeof unauthorizedHandler === 'function') {
      unauthorizedHandler();
    }

    throw apiError;
  }

  return data;
}

// Health
export function fetchApiHealth() {
  return apiRequest('/health', { skipAuthRedirect: true });
}

// Auth
export function registerUser(payload) {
  return apiRequest('/auth/register', { method: 'POST', body: payload, skipAuthRedirect: true });
}

export function loginUser(payload) {
  return apiRequest('/auth/login', { method: 'POST', body: payload, skipAuthRedirect: true });
}

export function logoutUser() {
  return apiRequest('/auth/logout', { method: 'POST', skipAuthRedirect: true });
}

export function fetchCurrentUser() {
  return apiRequest('/auth/me', { skipAuthRedirect: true });
}

// Products
export function fetchProducts(params = {}) {
  return apiRequest(`/products${buildQueryString(params)}`);
}

export function fetchProductById(id) {
  return apiRequest(`/products/${encodeURIComponent(id)}`);
}

export function createProduct(payload) {
  return apiRequest('/products', { method: 'POST', body: payload });
}

export function updateProduct(id, payload) {
  return apiRequest(`/products/${encodeURIComponent(id)}`, { method: 'PATCH', body: payload });
}

export function archiveProduct(id) {
  return apiRequest(`/products/${encodeURIComponent(id)}/archive`, { method: 'PATCH' });
}

export function restoreProduct(id) {
  return apiRequest(`/products/${encodeURIComponent(id)}/restore`, { method: 'PATCH' });
}

// Suppliers
export function fetchSuppliers(params = {}) {
  return apiRequest(`/suppliers${buildQueryString(params)}`);
}

export function fetchSupplierById(id) {
  return apiRequest(`/suppliers/${encodeURIComponent(id)}`);
}

export function createSupplier(payload) {
  return apiRequest('/suppliers', { method: 'POST', body: payload });
}

export function updateSupplier(id, payload) {
  return apiRequest(`/suppliers/${encodeURIComponent(id)}`, { method: 'PATCH', body: payload });
}

export function archiveSupplier(id) {
  return apiRequest(`/suppliers/${encodeURIComponent(id)}/archive`, { method: 'PATCH' });
}

export function restoreSupplier(id) {
  return apiRequest(`/suppliers/${encodeURIComponent(id)}/restore`, { method: 'PATCH' });
}

// Purchases
export function fetchPurchases(params = {}) {
  return apiRequest(`/purchases${buildQueryString(params)}`);
}

export function fetchPurchaseById(id) {
  return apiRequest(`/purchases/${encodeURIComponent(id)}`);
}

export function createPurchase(payload) {
  return apiRequest('/purchases', { method: 'POST', body: payload });
}

// Inventory & Stock Movements
export function fetchInventorySummary(params = {}) {
  return apiRequest(`/inventory${buildQueryString(params)}`);
}

export function fetchProductBatches(productId, params = {}) {
  return apiRequest(`/inventory/products/${encodeURIComponent(productId)}/batches${buildQueryString(params)}`);
}

export function createOpeningStock(payload) {
  return apiRequest('/inventory/opening-stock', { method: 'POST', body: payload });
}

export function adjustBatchStock(batchId, payload) {
  return apiRequest(`/inventory/batches/${encodeURIComponent(batchId)}/adjust`, {
    method: 'POST',
    body: payload,
  });
}

export function fetchStockMovements(params = {}) {
  return apiRequest(`/inventory/movements${buildQueryString(params)}`);
}

// Billing / POS & Sales
export function fetchPosCatalog(params = {}) {
  return apiRequest(`/sales/catalog${buildQueryString(params)}`);
}

export function checkoutSale(payload) {
  return apiRequest('/sales', { method: 'POST', body: payload });
}

export function fetchSales(params = {}) {
  return apiRequest(`/sales${buildQueryString(params)}`);
}

export function fetchSaleById(id) {
  return apiRequest(`/sales/${encodeURIComponent(id)}`);
}

// Stockouts (Missed Demand)
export function fetchStockouts(params = {}) {
  return apiRequest(`/stockouts${buildQueryString(params)}`);
}

export function createStockout(payload) {
  return apiRequest('/stockouts', { method: 'POST', body: payload });
}

// Alerts & Actions
export function fetchAlerts(params = {}) {
  return apiRequest(`/alerts${buildQueryString(params)}`);
}

export function fetchAlertById(id) {
  return apiRequest(`/alerts/${encodeURIComponent(id)}`);
}

export function refreshAlerts(payload = {}) {
  return apiRequest('/alerts/refresh', { method: 'POST', body: payload });
}

export function recordAlertAction(id, payload) {
  return apiRequest(`/alerts/${encodeURIComponent(id)}/actions`, {
    method: 'POST',
    body: payload,
  });
}

// Intelligence
export function fetchIntelligenceOverview(params = {}) {
  return apiRequest(`/intelligence/overview${buildQueryString(params)}`);
}

export function fetchExpiryIntelligence(params = {}) {
  return apiRequest(`/intelligence/expiry${buildQueryString(params)}`);
}

// Analytics
export function fetchAnalyticsOverview(params = {}) {
  return apiRequest(`/analytics/overview${buildQueryString(params)}`);
}

export function fetchProductAnalytics(params = {}) {
  return apiRequest(`/analytics/products${buildQueryString(params)}`);
}

export function fetchProductDrilldown(productId, params = {}) {
  return apiRequest(`/analytics/products/${encodeURIComponent(productId)}${buildQueryString(params)}`);
}

export function fetchOperationsAnalytics(params = {}) {
  return apiRequest(`/analytics/operations${buildQueryString(params)}`);
}

// AI Business Assistant (Read-Only)
export function fetchAiStatus() {
  return apiRequest('/ai/status');
}

export function askAiAssistant(payload) {
  return apiRequest('/ai/ask', { method: 'POST', body: payload });
}
