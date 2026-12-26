import { resolveDbClient } from '../utils/dbResolver.js';
import { validateAnalyticsQuery } from '../validators/analyticsValidator.js';
import {
  getAnalyticsOverview,
  getProductAndCategoryAnalytics,
  getProductDrilldown,
  getOperationsAnalytics,
} from '../services/analyticsService.js';

export async function getAnalyticsOverviewHandler(req, res) {
  const query = validateAnalyticsQuery(req.query);
  const db = await resolveDbClient(req);
  const result = await getAnalyticsOverview(db, req.auth, query);
  res.status(200).json(result);
}

export async function getProductAnalyticsHandler(req, res) {
  const query = validateAnalyticsQuery(req.query);
  const db = await resolveDbClient(req);
  const result = await getProductAndCategoryAnalytics(db, req.auth, query);
  res.status(200).json(result);
}

export async function getProductDrilldownHandler(req, res) {
  const query = validateAnalyticsQuery(req.query);
  const db = await resolveDbClient(req);
  const result = await getProductDrilldown(db, req.auth, req.params.productId, query);
  res.status(200).json(result);
}

export async function getOperationsAnalyticsHandler(req, res) {
  const query = validateAnalyticsQuery(req.query);
  const db = await resolveDbClient(req);
  const result = await getOperationsAnalytics(db, req.auth, query);
  res.status(200).json(result);
}
