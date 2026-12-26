import { resolveDbClient } from '../utils/dbResolver.js';
import { getTodayIsoDate } from '../utils/date.js';
import {
  validateInventoryListQuery,
  validateMovementListQuery,
  validateOpeningStockInput,
  validateBatchAdjustmentInput,
} from '../validators/inventoryValidator.js';
import {
  getInventorySummary,
  getProductBatches,
  getStockMovements,
  recordOpeningStock,
  adjustBatchStock,
} from '../services/inventoryService.js';

export async function listInventoryHandler(req, res) {
  const query = validateInventoryListQuery(req.query);
  const db = await resolveDbClient(req);
  const result = await getInventorySummary(db, req.auth, query);
  res.status(200).json(result);
}

export async function listProductBatchesHandler(req, res) {
  const rawStatus = typeof req.query.status === 'string' ? req.query.status.trim() : 'all';
  const status = ['all', 'active', 'depleted', 'expired', 'quarantined'].includes(rawStatus)
    ? rawStatus
    : 'all';
  const db = await resolveDbClient(req);
  const result = await getProductBatches(db, req.auth, req.params.productId, { status });
  res.status(200).json(result);
}

export async function createOpeningStockHandler(req, res) {
  const todayIso = getTodayIsoDate(req.auth.store?.timezone || 'Asia/Kolkata');
  const input = validateOpeningStockInput(req.body, todayIso);
  const db = await resolveDbClient(req);
  const result = await recordOpeningStock(db, req.auth, input);
  res.status(201).json(result);
}

export async function adjustBatchStockHandler(req, res) {
  const input = validateBatchAdjustmentInput(req.body);
  const db = await resolveDbClient(req);
  const result = await adjustBatchStock(db, req.auth, req.params.batchId, input);
  res.status(200).json(result);
}

export async function listMovementsHandler(req, res) {
  const query = validateMovementListQuery(req.query);
  const db = await resolveDbClient(req);
  const result = await getStockMovements(db, req.auth.storeId, query);
  res.status(200).json(result);
}
