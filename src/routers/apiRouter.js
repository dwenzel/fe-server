/**
 * API Router for backend endpoints
 */
import { Router } from 'express';
import logger from '../services/logger.js';
import config from '../config.js';
import { createTargetGuard } from '../middleware/target.js';
import { createStatusRouter } from './statusRouter.js';
import { createTypesRouter } from './typesRouter.js';
import { createQueryRouter } from './queryRouter.js';

/**
 * Creates and configures the API router
 * @param {Object} pagesMiddleware - Pages middleware instance
 * @param {Object} itemsMiddleware - Items middleware instance
 * @param {Object} [typeRegistry] - Type registry; without it, no type endpoints are mounted
 * @param {Object} [selectionResolver] - Resolves selections; without it, no query endpoints are mounted
 * @param {Object} [templateSet] - manifest of the active template set, reported on the version endpoint
 * @param {Object} [sharedMiddleware] - shared data endpoints; without it, none are mounted
 * @param {Object} [batchMiddleware] - the batch endpoint; without it, none is mounted
 * @returns {Router} Configured Express router
 */
export function createApiRouter(pagesMiddleware, itemsMiddleware, typeRegistry, selectionResolver, templateSet, sharedMiddleware, batchMiddleware) {
  const apiRouter = Router();
  const apiVersion = config.api.version;
  
  // Health check endpoint
  apiRouter.get('/health', (req, res) => {
    res.status(200).json({ status: 'healthy' });
  });
  
  // API version endpoint
  apiRouter.get('/version', (req, res) => {
    const body = {
      version: apiVersion,
      server: 'Frontend Server API'
    };
    body.target = config.server.target;
    if (templateSet) {
      body.templateSet = { name: templateSet.name, version: templateSet.version };
    }
    res.status(200).json(body);
  });
  
  // Read-only type definitions
  if (typeRegistry) {
    apiRouter.use('/types', createTypesRouter(typeRegistry));
  }

  // Public query of independent items and pages by type
  if (typeRegistry && selectionResolver) {
    apiRouter.use('/query', createQueryRouter(selectionResolver, typeRegistry));
  }

  // A write meant for another target is refused before any backend route
  apiRouter.use('/backend', createTargetGuard(config.server.target));

  // Mount backend routes for CRUD operations
  apiRouter.use('/backend/pages', pagesMiddleware.getRouter());
  apiRouter.use('/backend/items', itemsMiddleware.getRouter());
  apiRouter.use('/backend/status', createStatusRouter(pagesMiddleware.repository, config.server.target));
  if (sharedMiddleware) {
    apiRouter.use('/backend/shared', sharedMiddleware.getRouter());
  }
  if (batchMiddleware) {
    apiRouter.use('/backend/batch', batchMiddleware.getRouter());
  }
  
  // Error handling middleware: Express recognises it by its four parameters,
  // so next must stay even though it is not called.
  // eslint-disable-next-line no-unused-vars
  apiRouter.use((err, req, res, next) => {
    logger.error(`API error: ${err.stack}`);
    res.status(500).json({ error: 'Internal server error' });
  });
  
  return apiRouter;
}