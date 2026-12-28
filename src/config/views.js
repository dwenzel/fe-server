/**
 * Settings of the views a template set declares (see services/views/views.js):
 *
 *   VIEW_MAX_ITEMS   the most entries one view answer may hold, default 2000. A view whose limit is
 *                    higher is refused when its set is validated.
 */

export const VIEW_DEFAULTS = { maxItems: 2000 };

/**
 * Thrown when a view setting cannot be used; names the setting.
 */
export class ViewsConfigurationError extends Error {
  constructor(setting, message) {
    super(`${setting}: ${message}`);
    this.name = 'ViewsConfigurationError';
    this.setting = setting;
  }
}

/**
 * @param {Object} env - e.g. process.env
 * @returns {{ maxItems: number }}
 * @throws {ViewsConfigurationError}
 */
export function viewsFrom(env = {}) {
  const value = env.VIEW_MAX_ITEMS;
  if (value === undefined || value.trim() === '') {
    return { ...VIEW_DEFAULTS };
  }
  const text = value.trim();
  if (!/^[0-9]+$/.test(text) || Number(text) === 0) {
    throw new ViewsConfigurationError('VIEW_MAX_ITEMS', `"${value}" is not a positive whole number`);
  }
  return { maxItems: Number(text) };
}
