import { Router } from 'express';
import healthRoutes from './healthRoutes.js';
import { createAuthRoutes } from './authRoutes.js';
import productRoutes from './productRoutes.js';
import supplierRoutes from './supplierRoutes.js';

export function createApiRoutes({ authRouteOptions } = {}) {
  const router = Router();

  router.use('/health', healthRoutes);
  router.use('/auth', createAuthRoutes(authRouteOptions));
  router.use('/products', productRoutes);
  router.use('/suppliers', supplierRoutes);

  return router;
}

export default createApiRoutes();
