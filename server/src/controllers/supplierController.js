import { resolveDbClient } from '../utils/dbResolver.js';
import {
  validateSupplierListQuery,
  validateSupplierCreateInput,
  validateSupplierUpdateInput,
} from '../validators/supplierValidator.js';
import {
  getSuppliers,
  getSupplierOrThrow,
  createNewSupplier,
  modifySupplier,
  archiveSupplierById,
  restoreSupplierById,
} from '../services/supplierService.js';

export async function listSuppliersHandler(req, res) {
  const query = validateSupplierListQuery(req.query);
  const db = await resolveDbClient(req);
  const result = await getSuppliers(db, req.auth.storeId, query);
  res.status(200).json(result);
}

export async function getSupplierHandler(req, res) {
  const db = await resolveDbClient(req);
  const supplier = await getSupplierOrThrow(db, req.auth.storeId, req.params.id);
  res.status(200).json({ supplier });
}

export async function createSupplierHandler(req, res) {
  const input = validateSupplierCreateInput(req.body);
  const db = await resolveDbClient(req);
  const supplier = await createNewSupplier(db, req.auth.storeId, input);
  res.status(201).json({ supplier });
}

export async function updateSupplierHandler(req, res) {
  const updates = validateSupplierUpdateInput(req.body);
  const db = await resolveDbClient(req);
  const supplier = await modifySupplier(db, req.auth.storeId, req.params.id, updates);
  res.status(200).json({ supplier });
}

export async function archiveSupplierHandler(req, res) {
  const db = await resolveDbClient(req);
  const supplier = await archiveSupplierById(db, req.auth.storeId, req.params.id);
  res.status(200).json({ supplier });
}

export async function restoreSupplierHandler(req, res) {
  const db = await resolveDbClient(req);
  const supplier = await restoreSupplierById(db, req.auth.storeId, req.params.id);
  res.status(200).json({ supplier });
}
