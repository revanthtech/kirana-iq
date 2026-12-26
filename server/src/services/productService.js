import crypto from 'node:crypto';
import { AppError, isUniqueConstraintError } from '../utils/AppError.js';
import {
  listProducts,
  findProductById,
  findProductBySku,
  findProductByBarcode,
  createProduct,
  updateProduct,
  setProductActiveStatus,
} from '../repositories/productRepository.js';
import { findSupplierById } from '../repositories/supplierRepository.js';

async function verifySupplierBelongsToStore(db, storeId, supplierId) {
  if (!supplierId) return;
  const supplier = await findSupplierById(db, storeId, supplierId);
  if (!supplier || !supplier.isActive) {
    throw new AppError(
      400,
      'INVALID_SUPPLIER',
      'Selected supplier does not exist or is archived in your store.',
      { defaultSupplierId: 'Select an active supplier from your store.' }
    );
  }
}

export async function getProducts(db, storeId, query) {
  return listProducts(db, storeId, query);
}

export async function getProductOrThrow(db, storeId, productId) {
  const product = await findProductById(db, storeId, productId);
  if (!product) {
    throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Product not found.');
  }
  return product;
}

export async function createNewProduct(db, storeId, input) {
  await verifySupplierBelongsToStore(db, storeId, input.defaultSupplierId);

  const existingSku = await findProductBySku(db, storeId, input.sku);
  if (existingSku) {
    throw new AppError(409, 'DUPLICATE_SKU', 'A product with this SKU already exists.', {
      sku: 'This SKU is already in use.',
    });
  }

  if (input.barcode) {
    const existingBarcode = await findProductByBarcode(db, storeId, input.barcode);
    if (existingBarcode) {
      throw new AppError(
        409,
        'DUPLICATE_BARCODE',
        'A product with this barcode already exists.',
        { barcode: 'This barcode is already assigned to another product.' }
      );
    }
  }

  const nowIso = new Date().toISOString();
  try {
    return await createProduct(db, storeId, {
      id: crypto.randomUUID(),
      ...input,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new AppError(
        409,
        'PRODUCT_CONFLICT',
        'A product with this SKU or barcode already exists.'
      );
    }
    throw error;
  }
}

export async function modifyProduct(db, storeId, productId, updates) {
  const current = await getProductOrThrow(db, storeId, productId);

  const nextMrp = Object.prototype.hasOwnProperty.call(updates, 'mrpPaise')
    ? updates.mrpPaise
    : current.mrpPaise;
  const nextSelling = Object.prototype.hasOwnProperty.call(updates, 'sellingPricePaise')
    ? updates.sellingPricePaise
    : current.sellingPricePaise;

  if (nextSelling > nextMrp) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Selling price cannot exceed MRP.', {
      sellingPricePaise: 'Selling price cannot exceed MRP.',
    });
  }

  if (
    Object.prototype.hasOwnProperty.call(updates, 'defaultSupplierId') &&
    updates.defaultSupplierId &&
    updates.defaultSupplierId !== current.defaultSupplierId
  ) {
    await verifySupplierBelongsToStore(db, storeId, updates.defaultSupplierId);
  }

  if (updates.sku && updates.sku !== current.sku) {
    const dupSku = await findProductBySku(db, storeId, updates.sku);
    if (dupSku && dupSku !== productId) {
      throw new AppError(409, 'DUPLICATE_SKU', 'A product with this SKU already exists.', {
        sku: 'This SKU is already in use.',
      });
    }
  }

  if (
    Object.prototype.hasOwnProperty.call(updates, 'barcode') &&
    updates.barcode &&
    updates.barcode !== current.barcode
  ) {
    const dupBarcode = await findProductByBarcode(db, storeId, updates.barcode);
    if (dupBarcode && dupBarcode !== productId) {
      throw new AppError(
        409,
        'DUPLICATE_BARCODE',
        'A product with this barcode already exists.',
        { barcode: 'This barcode is already assigned to another product.' }
      );
    }
  }

  try {
    return await updateProduct(db, storeId, productId, updates, new Date().toISOString());
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new AppError(
        409,
        'PRODUCT_CONFLICT',
        'A product with this SKU or barcode already exists.'
      );
    }
    throw error;
  }
}

export async function archiveProductById(db, storeId, productId) {
  await getProductOrThrow(db, storeId, productId);
  return setProductActiveStatus(db, storeId, productId, false, new Date().toISOString());
}

export async function restoreProductById(db, storeId, productId) {
  await getProductOrThrow(db, storeId, productId);
  return setProductActiveStatus(db, storeId, productId, true, new Date().toISOString());
}
