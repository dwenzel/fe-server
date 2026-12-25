/**
 * Security headers sent with every response (see middleware/securityHeaders.js):
 *
 *   SECURITY_HEADERS   on (default) or off; off leaves the headers to a reverse proxy
 *   FRAME_OPTIONS      SAMEORIGIN (default), DENY or off: X-Frame-Options
 *   HSTS_MAX_AGE       seconds for Strict-Transport-Security; unset or 0: not sent
 */

/**
 * Thrown when one of these settings cannot be used; names the setting.
 */
export class SecurityHeadersConfigurationError extends Error {
  constructor(setting, message) {
    super(`${setting}: ${message}`);
    this.name = 'SecurityHeadersConfigurationError';
    this.setting = setting;
  }
}

const text = value => (value ?? '').trim();

/**
 * @param {Object} env - e.g. process.env
 * @returns {{ enabled: boolean, frameOptions: 'SAMEORIGIN'|'DENY'|null, hstsMaxAge: number }}
 * @throws {SecurityHeadersConfigurationError}
 */
export function securityHeadersFrom(env) {
  const switched = text(env.SECURITY_HEADERS).toLowerCase() || 'on';
  if (!['on', 'off'].includes(switched)) {
    throw new SecurityHeadersConfigurationError('SECURITY_HEADERS', `"${env.SECURITY_HEADERS}" is neither on nor off`);
  }

  const frame = text(env.FRAME_OPTIONS).toUpperCase() || 'SAMEORIGIN';
  if (!['SAMEORIGIN', 'DENY', 'OFF'].includes(frame)) {
    throw new SecurityHeadersConfigurationError('FRAME_OPTIONS', `"${env.FRAME_OPTIONS}" is not SAMEORIGIN, DENY or off`);
  }

  const hsts = text(env.HSTS_MAX_AGE) || '0';
  if (!/^[0-9]+$/.test(hsts)) {
    throw new SecurityHeadersConfigurationError('HSTS_MAX_AGE', `"${env.HSTS_MAX_AGE}" is not a whole number of seconds`);
  }

  return {
    enabled: switched === 'on',
    frameOptions: frame === 'OFF' ? null : frame,
    hstsMaxAge: Number(hsts)
  };
}
