/**
 * Content Security Policy settings (see middleware/contentSecurityPolicy.js):
 *
 *   CONTENT_SECURITY_POLICY   off, report-only (default) or enforce
 *   CSP_REPORT_URI            address browsers send violation reports to; unset: none
 */

export const CSP_MODES = ['off', 'report-only', 'enforce'];

/**
 * Thrown when one of these settings cannot be used; names the setting.
 */
export class ContentSecurityPolicyConfigurationError extends Error {
  constructor(setting, message) {
    super(`${setting}: ${message}`);
    this.name = 'ContentSecurityPolicyConfigurationError';
    this.setting = setting;
  }
}

const text = value => (value ?? '').trim();

/**
 * @param {Object} env - e.g. process.env
 * @returns {{ mode: 'off'|'report-only'|'enforce', reportUri: string|null }}
 * @throws {ContentSecurityPolicyConfigurationError}
 */
export function contentSecurityPolicyFrom(env) {
  const mode = text(env.CONTENT_SECURITY_POLICY).toLowerCase() || 'report-only';
  if (!CSP_MODES.includes(mode)) {
    throw new ContentSecurityPolicyConfigurationError('CONTENT_SECURITY_POLICY',
      `"${env.CONTENT_SECURITY_POLICY}" is not off, report-only or enforce`);
  }
  const reportUri = text(env.CSP_REPORT_URI);
  if (/[\s;,]/.test(reportUri)) {
    throw new ContentSecurityPolicyConfigurationError('CSP_REPORT_URI',
      `"${env.CSP_REPORT_URI}" must be one address without spaces, semicolons or commas`);
  }
  return { mode, reportUri: reportUri || null };
}
