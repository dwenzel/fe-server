/**
 * Slug resolver middleware for hierarchical page routing
 */
import logger from '../../services/logger.js';

/**
 * Converts a slug path into segments
 * @param {string} slugPath - The path with slug segments
 * @returns {string[]} Array of slug segments
 */
export function parseSlugPath(slugPath) {
  // Remove leading and trailing slashes, then split by /
  return slugPath.replace(/^\/+|\/+$/g, '').split('/').filter(Boolean);
}

/**
 * Create the slug resolver middleware
 * @param {Object} pagesMiddleware - The pages middleware instance
 * @returns {Function} Express middleware function
 */
export function createSlugResolver(pagesMiddleware) {
  return async function slugResolver(req, res, next) {
    // Get the full path from the URL without query parameters
    const fullPath = req.path.split('?')[0];

    // Skip API paths - we only want to resolve slug paths for frontend
    if (fullPath.startsWith('/api/')) {
      return next();
    }

    try {
      const segments = parseSlugPath(fullPath);
      const page = await pagesMiddleware.repository.resolvePath(segments);
      if (page) {
        req.resolvedPage = page;
      } else if (segments.length === 0) {
        logger.warn('No root page found when trying to resolve the root path "/"');
      } else {
        logger.warn(`Could not resolve path: "${fullPath}"`);
      }
      next();
    } catch (error) {
      logger.error(`Error resolving slug path: ${error.message}`, error);
      next(error);
    }
  };
}
