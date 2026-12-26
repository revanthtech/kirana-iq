import { resolveDbClient } from '../utils/dbResolver.js';
import {
  validateProductListQuery,
  validateProductCreateInput,
  validateProductUpdateInput,
} from '../validators/productValidator.js';
import {
  getProducts,
  getProductOrThrow,
  createNewProduct,
  modifyProduct,
  archiveProductById,
  restoreProductById,
} from '../services/productService.js';

export async function listProductsHandler(req, res) {
  const query = validateProductListQuery(req.query);
  const db = await resolveDbClient(req);
  const result = await getProducts(db, req.auth.storeId, query);
  res.status(200).json(result);
}

export async function getProductHandler(req, res) {
  const db = await resolveDbClient(req);
  const product = await getProductOrThrow(db, req.auth.storeId, req.params.id);
  res.status(200).json({ product });
}

export async function createProductHandler(req, res) {
  const input = validateProductCreateInput(req.body);
  const db = await resolveDbClient(req);
  const product = await createNewProduct(db, req.auth.storeId, input);
  res.status(201).json({ product });
}

export async function updateProductHandler(req, res) {
  const updates = validateProductUpdateInput(req.body);
  const db = await resolveDbClient(req);
  const product = await modifyProduct(db, req.auth.storeId, req.params.id, updates);
  res.status(200).json({ product });
}

export async function archiveProductHandler(req, res) {
  const db = await resolveDbClient(req);
  const product = await archiveProductById(db, req.auth.storeId, req.params.id);
  res.status(200).json({ product });
}

export async function restoreProductHandler(req, res) {
  const db = await resolveDbClient(req);
  const product = await restoreProductById(db, req.auth.storeId, req.params.id);
  res.status(200).json({ product });
}
