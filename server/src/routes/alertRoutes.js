import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/authMiddleware.js';
import {
  listAlertsHandler,
  getAlertDetailHandler,
  refreshAlertsHandler,
  recordAlertActionHandler,
} from '../controllers/alertController.js';

const router = Router();

router.use(requireAuth);

router.get('/', listAlertsHandler);
router.post('/refresh', requireRole('owner', 'manager'), refreshAlertsHandler);
router.get('/:id', getAlertDetailHandler);
router.post('/:id/actions', recordAlertActionHandler);

export default router;
