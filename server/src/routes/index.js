import { Router } from 'express';
import healthRoutes from './healthRoutes.js';
import { createAuthRoutes } from './authRoutes.js';
import productRoutes from './productRoutes.js';
import supplierRoutes from './supplierRoutes.js';
import purchaseRoutes from './purchaseRoutes.js';
import inventoryRoutes from './inventoryRoutes.js';
import saleRoutes from './saleRoutes.js';
import stockoutRoutes from './stockoutRoutes.js';
import alertRoutes from './alertRoutes.js';
import intelligenceRoutes from './intelligenceRoutes.js';
import analyticsRoutes from './analyticsRoutes.js';
import { createAiRoutes } from './aiRoutes.js';

export function createApiRoutes({ authRouteOptions, aiRouteOptions } = {}) {
  const router = Router();

  router.use('/health', healthRoutes);
  router.use('/auth', createAuthRoutes(authRouteOptions));
  router.use('/products', productRoutes);
  router.use('/suppliers', supplierRoutes);
  router.use('/purchases', purchaseRoutes);
  router.use('/inventory', inventoryRoutes);
  router.use('/sales', saleRoutes);
  router.use('/stockouts', stockoutRoutes);
  router.use('/alerts', alertRoutes);
  router.use('/intelligence', intelligenceRoutes);
  router.use('/analytics', analyticsRoutes);
  router.use('/ai', createAiRoutes(aiRouteOptions));

  return router;
}

export default createApiRoutes();
