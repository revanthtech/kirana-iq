import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/authMiddleware.js';
import {
  listPurchasesHandler,
  getPurchaseDetailHandler,
  createPurchaseHandler,
} from '../controllers/purchaseController.js';

const router = Router();

router.use(requireAuth);

router.get('/', listPurchasesHandler);
router.get('/:id', getPurchaseDetailHandler);
router.post('/', requireRole('owner', 'manager'), createPurchaseHandler);

export default router;
