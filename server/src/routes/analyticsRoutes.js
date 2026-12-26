import { Router } from 'express';
import { requireAuth } from '../middleware/authMiddleware.js';
import {
  getAnalyticsOverviewHandler,
  getProductAnalyticsHandler,
  getProductDrilldownHandler,
  getOperationsAnalyticsHandler,
} from '../controllers/analyticsController.js';

const router = Router();

router.use(requireAuth);

router.get('/overview', getAnalyticsOverviewHandler);
router.get('/products', getProductAnalyticsHandler);
router.get('/products/:productId', getProductDrilldownHandler);
router.get('/operations', getOperationsAnalyticsHandler);

export default router;
