import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/authMiddleware.js';
import {
  listInventoryHandler,
  listProductBatchesHandler,
  createOpeningStockHandler,
  adjustBatchStockHandler,
  listMovementsHandler,
} from '../controllers/inventoryController.js';

const router = Router();

router.use(requireAuth);

router.get('/', listInventoryHandler);
router.get('/movements', listMovementsHandler);
router.get('/products/:productId/batches', listProductBatchesHandler);
router.post('/opening-stock', requireRole('owner', 'manager'), createOpeningStockHandler);
router.post('/batches/:batchId/adjust', requireRole('owner', 'manager'), adjustBatchStockHandler);

export default router;
