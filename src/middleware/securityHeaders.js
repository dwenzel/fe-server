/**
 * Headers that limit what browsers do with a response: no MIME sniffing, the origin only as
 * referrer to other sites, no framing by other origins and, if configured, HTTPS only. They are
 * set before any route runs, so a route can still replace one, as the delivery of uploaded
 * files does with its own policy.
 */

/**
 * @param {{ enabled: boolean, frameOptions: string|null, hstsMaxAge: number }} settings
 *   from config/security-headers.js
 * @returns {import('express').RequestHandler|null} null with SECURITY_HEADERS=off
 */
export function createSecurityHeaders(settings) {
  if (!settings.enabled) {
    return null;
  }
  const headers = {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin'
  };
  if (settings.frameOptions) {
    headers['X-Frame-Options'] = settings.frameOptions;
  }
  if (settings.hstsMaxAge > 0) {
    headers['Strict-Transport-Security'] = `max-age=${settings.hstsMaxAge}`;
  }
  const entries = Object.entries(headers);
  return (req, res, next) => {
    for (const [name, value] of entries) {
      res.setHeader(name, value);
    }
    next();
  };
}
