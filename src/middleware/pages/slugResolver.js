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
 * Create the slug resolver middleware.
 *
 * A path that matches a stored page completely sets req.resolvedPage. Below a record page (see
 * services/records/record-pages.js), a path whose remaining segments name a record sets
 * req.resolvedPage to the record page and req.record to { record, fresh }; a source without a
 * usable answer sets req.recordFailure to { status, page }. Any other path sets req.nearestPage,
 * the context of the 404 answer.
 * @param {Object} pagesMiddleware - The pages middleware instance
 * @param {Object} [recordPages] - the RecordPages of the active set
 * @returns {Function} Express middleware function
 */
export function createSlugResolver(pagesMiddleware, recordPages = null) {
  return async function slugResolver(req, res, next) {
    // Get the full path from the URL without query parameters
    const fullPath = req.path.split('?')[0];

    // Skip API paths - we only want to resolve slug paths for frontend
    if (fullPath.startsWith('/api/')) {
      return next();
    }

    try {
      const segments = parseSlugPath(fullPath);
      const { page, complete, matched } = await pagesMiddleware.repository.resolveNearest(segments);
      // A page without a type has the type default
      const type = page && page.type !== undefined ? page.type : 'default';
      const found = !complete && page && recordPages && recordPages.has(type)
        ? await recordPages.find(type, segments.slice(matched), req.headers)
        : null;
      if (complete) {
        req.resolvedPage = page;
      } else if (found && found.record) {
        req.resolvedPage = page;
        req.record = found;
      } else if (found) {
        req.recordFailure = { status: found.status, page };
      } else if (page) {
        // The nearest stored page above an unmatched address: the context of the error answer
        req.nearestPage = page;
        logger.warn(`Could not resolve path: "${fullPath}"`);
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
