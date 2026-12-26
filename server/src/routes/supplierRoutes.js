import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/authMiddleware.js';
import {
  listSuppliersHandler,
  getSupplierHandler,
  createSupplierHandler,
  updateSupplierHandler,
  archiveSupplierHandler,
  restoreSupplierHandler,
} from '../controllers/supplierController.js';

const router = Router();

router.use(requireAuth);

router.get('/', listSuppliersHandler);
router.get('/:id', getSupplierHandler);
router.post('/', requireRole('owner', 'manager'), createSupplierHandler);
router.patch('/:id', requireRole('owner', 'manager'), updateSupplierHandler);
router.patch('/:id/archive', requireRole('owner', 'manager'), archiveSupplierHandler);
router.patch('/:id/restore', requireRole('owner', 'manager'), restoreSupplierHandler);

export default router;
