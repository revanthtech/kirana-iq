import { Router } from 'express';
import { requireAuth } from '../middleware/authMiddleware.js';
import { listStockoutsHandler, createStockoutHandler } from '../controllers/stockoutController.js';

const router = Router();

router.use(requireAuth);

router.get('/', listStockoutsHandler);
router.post('/', createStockoutHandler);

export default router;
