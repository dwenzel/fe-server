/**
 * The last error handler of the app. Express recognises an error handler by its four parameters,
 * so `next` stays although it is not called.
 *
 * A client error raised before a route, such as a body that is not JSON (400) or above the size
 * limit (413), is answered with its status and message. Any other error is logged and answered
 * with 500, without internal details. Client errors may be revalidated, server errors are not kept
 * (Cache-Control no-cache and no-store).
 */
export function createErrorHandler(logger) {
  // eslint-disable-next-line no-unused-vars
  return (err, req, res, next) => {
    const status = Number.isInteger(err.status) ? err.status : err.statusCode;
    if (Number.isInteger(status) && status >= 400 && status < 500 && err.expose !== false) {
      logger.warn(`Rejected request ${req.method} ${req.originalUrl}: ${status} ${err.message}`);
      return res.status(status).set('Cache-Control', 'no-cache').json({ error: err.message });
    }
    logger.error(`Unhandled error: ${err.stack}`);
    res.status(500).set('Cache-Control', 'no-store').json({ error: 'Internal server error' });
  };
}
