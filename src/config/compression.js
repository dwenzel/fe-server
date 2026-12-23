/**
 * Settings of response compression (see middleware/compression.js):
 *
 *   COMPRESSION             on (default) or off; off when a reverse proxy in front of the server compresses
 *   COMPRESSION_THRESHOLD   bytes; smaller responses are sent uncompressed, default 1024
 *   COMPRESSION_LEVEL       gzip level 1–9 for responses compressed as they are sent, default 6
 */

export const COMPRESSION_DEFAULTS = { enabled: true, threshold: 1024, level: 6 };

/**
 * Thrown when a compression setting cannot be used; names the setting.
 */
export class CompressionConfigurationError extends Error {
  constructor(setting, message) {
    super(`${setting}: ${message}`);
    this.name = 'CompressionConfigurationError';
    this.setting = setting;
  }
}

const given = value => value !== undefined && value.trim() !== '';

function wholeNumber(setting, value, fallback, { min, max = Infinity, description }) {
  if (!given(value)) {
    return fallback;
  }
  const text = value.trim();
  if (!/^[0-9]+$/.test(text) || Number(text) < min || Number(text) > max) {
    throw new CompressionConfigurationError(setting, `"${value}" is not ${description}`);
  }
  return Number(text);
}

/**
 * The compression settings of an environment.
 * @param {Object} env - e.g. process.env
 * @returns {{ enabled: boolean, threshold: number, level: number }}
 * @throws {CompressionConfigurationError}
 */
export function compressionFrom(env) {
  let enabled = COMPRESSION_DEFAULTS.enabled;
  if (given(env.COMPRESSION)) {
    const value = env.COMPRESSION.trim();
    if (value !== 'on' && value !== 'off') {
      throw new CompressionConfigurationError('COMPRESSION', `unknown value "${value}"; use on or off`);
    }
    enabled = value === 'on';
  }
  return {
    enabled,
    threshold: wholeNumber('COMPRESSION_THRESHOLD', env.COMPRESSION_THRESHOLD, COMPRESSION_DEFAULTS.threshold,
      { min: 0, description: 'a whole number of 0 or more' }),
    level: wholeNumber('COMPRESSION_LEVEL', env.COMPRESSION_LEVEL, COMPRESSION_DEFAULTS.level,
      { min: 1, max: 9, description: 'a whole number from 1 to 9' })
  };
}
