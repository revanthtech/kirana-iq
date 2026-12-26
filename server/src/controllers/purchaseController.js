import { resolveDbClient } from '../utils/dbResolver.js';
import { getTodayIsoDate } from '../utils/date.js';
import {
  validatePurchaseListQuery,
  validateCreatePurchaseInput,
} from '../validators/purchaseValidator.js';
import {
  getPurchases,
  getPurchaseDetailOrThrow,
  receivePurchase,
} from '../services/purchaseService.js';

export async function listPurchasesHandler(req, res) {
  const query = validatePurchaseListQuery(req.query);
  const db = await resolveDbClient(req);
  const result = await getPurchases(db, req.auth.storeId, query);
  res.status(200).json(result);
}

export async function getPurchaseDetailHandler(req, res) {
  const db = await resolveDbClient(req);
  const result = await getPurchaseDetailOrThrow(db, req.auth.storeId, req.params.id);
  res.status(200).json(result);
}

export async function createPurchaseHandler(req, res) {
  const todayIso = getTodayIsoDate(req.auth.store?.timezone || 'Asia/Kolkata');
  const input = validateCreatePurchaseInput(req.body, todayIso);
  const db = await resolveDbClient(req);
  const result = await receivePurchase(db, req.auth, input);
  res.status(201).json(result);
}
