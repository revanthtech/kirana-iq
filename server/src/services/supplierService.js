import crypto from 'node:crypto';
import { AppError } from '../utils/AppError.js';
import {
  listSuppliers,
  findSupplierById,
  createSupplier,
  updateSupplier,
  setSupplierActiveStatus,
} from '../repositories/supplierRepository.js';

export async function getSuppliers(db, storeId, query) {
  return listSuppliers(db, storeId, query);
}

export async function getSupplierOrThrow(db, storeId, supplierId) {
  const supplier = await findSupplierById(db, storeId, supplierId);
  if (!supplier) {
    throw new AppError(404, 'SUPPLIER_NOT_FOUND', 'Supplier not found.');
  }
  return supplier;
}

export async function createNewSupplier(db, storeId, input) {
  const nowIso = new Date().toISOString();
  return createSupplier(db, storeId, {
    id: crypto.randomUUID(),
    ...input,
    createdAt: nowIso,
    updatedAt: nowIso,
  });
}

export async function modifySupplier(db, storeId, supplierId, updates) {
  await getSupplierOrThrow(db, storeId, supplierId);
  return updateSupplier(db, storeId, supplierId, updates, new Date().toISOString());
}

export async function archiveSupplierById(db, storeId, supplierId) {
  await getSupplierOrThrow(db, storeId, supplierId);
  return setSupplierActiveStatus(db, storeId, supplierId, false, new Date().toISOString());
}

export async function restoreSupplierById(db, storeId, supplierId) {
  await getSupplierOrThrow(db, storeId, supplierId);
  return setSupplierActiveStatus(db, storeId, supplierId, true, new Date().toISOString());
}
