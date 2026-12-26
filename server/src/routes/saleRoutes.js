import { Router } from 'express';
import { requireAuth } from '../middleware/authMiddleware.js';
import {
  listPosCatalogHandler,
  listSalesHandler,
  getSaleDetailHandler,
  checkoutSaleHandler,
} from '../controllers/saleController.js';

const router = Router();

// All authenticated store staff (owner, manager, cashier) can operate POS and view store sales history.
router.use(requireAuth);

router.get('/catalog', listPosCatalogHandler);
router.get('/', listSalesHandler);
router.get('/:id', getSaleDetailHandler);
router.post('/', checkoutSaleHandler);

export default router;
