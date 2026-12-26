import { resolveDbClient } from '../utils/dbResolver.js';
import {
  validatePosCatalogQuery,
  validateSaleListQuery,
  validateCheckoutInput,
} from '../validators/saleValidator.js';
import {
  getPosCatalog,
  getSales,
  getSaleDetailOrThrow,
  completePosSale,
} from '../services/saleService.js';

export async function listPosCatalogHandler(req, res) {
  const query = validatePosCatalogQuery(req.query);
  const db = await resolveDbClient(req);
  const result = await getPosCatalog(db, req.auth, query);
  res.status(200).json(result);
}

export async function listSalesHandler(req, res) {
  const query = validateSaleListQuery(req.query);
  const db = await resolveDbClient(req);
  const result = await getSales(db, req.auth.storeId, query);
  res.status(200).json(result);
}

export async function getSaleDetailHandler(req, res) {
  const db = await resolveDbClient(req);
  const result = await getSaleDetailOrThrow(db, req.auth.storeId, req.params.id);
  res.status(200).json(result);
}

export async function checkoutSaleHandler(req, res) {
  const input = validateCheckoutInput(req.body);
  const db = await resolveDbClient(req);
  const result = await completePosSale(db, req.auth, input);
  res.status(201).json(result);
}
