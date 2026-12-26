import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/authMiddleware.js';
import {
  listProductsHandler,
  getProductHandler,
  createProductHandler,
  updateProductHandler,
  archiveProductHandler,
  restoreProductHandler,
} from '../controllers/productController.js';

const router = Router();

router.use(requireAuth);

router.get('/', listProductsHandler);
router.get('/:id', getProductHandler);
router.post('/', requireRole('owner', 'manager'), createProductHandler);
router.patch('/:id', requireRole('owner', 'manager'), updateProductHandler);
router.patch('/:id/archive', requireRole('owner', 'manager'), archiveProductHandler);
router.patch('/:id/restore', requireRole('owner', 'manager'), restoreProductHandler);

export default router;
