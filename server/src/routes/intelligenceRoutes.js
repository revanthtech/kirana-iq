import { Router } from 'express';
import { requireAuth } from '../middleware/authMiddleware.js';
import {
  getIntelligenceOverviewHandler,
  getExpiryIntelligenceHandler,
} from '../controllers/intelligenceController.js';

const router = Router();

router.use(requireAuth);

router.get('/overview', getIntelligenceOverviewHandler);
router.get('/expiry', getExpiryIntelligenceHandler);

export default router;
