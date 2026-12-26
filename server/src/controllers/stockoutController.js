import { resolveDbClient } from '../utils/dbResolver.js';
import {
  validateStockoutListQuery,
  validateCreateStockoutInput,
} from '../validators/stockoutValidator.js';
import { getStockoutEvents, logStockoutEvent } from '../services/stockoutService.js';

export async function listStockoutsHandler(req, res) {
  const query = validateStockoutListQuery(req.query);
  const db = await resolveDbClient(req);
  const result = await getStockoutEvents(
    db,
    req.auth.storeId,
    query,
    req.auth.store?.timezone || 'Asia/Kolkata'
  );
  res.status(200).json(result);
}

export async function createStockoutHandler(req, res) {
  const input = validateCreateStockoutInput(req.body);
  const db = await resolveDbClient(req);
  const result = await logStockoutEvent(db, req.auth, input);
  res.status(201).json(result);
}
