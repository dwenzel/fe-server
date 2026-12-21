/**
 * Time zone of the server (TIME_ZONE, an IANA name such as Europe/Berlin; default UTC). Templates
 * show date-times in it, and compare dates as seen in it.
 */

export const DEFAULT_TIME_ZONE = 'UTC';

/**
 * Thrown when the configured time zone is not known to Intl.
 */
export class TimeZoneConfigurationError extends Error {
  constructor(value) {
    super(`unknown time zone "${value}"; use an IANA name such as Europe/Berlin`);
    this.name = 'TimeZoneConfigurationError';
  }
}

/**
 * The time zone of a configured value, in the spelling Intl uses.
 * @param {string} [value] - e.g. process.env.TIME_ZONE; empty or missing gives the default
 * @returns {string}
 * @throws {TimeZoneConfigurationError} if Intl does not know the value
 */
export function timeZoneFrom(value) {
  if (value === undefined || value.trim() === '') {
    return DEFAULT_TIME_ZONE;
  }
  try {
    return new Intl.DateTimeFormat('en', { timeZone: value.trim() }).resolvedOptions().timeZone;
  } catch {
    throw new TimeZoneConfigurationError(value);
  }
}

/**
 * The configured time zone, or the default if it is not valid. The server refuses to start with an
 * invalid one, so the default only applies where the configuration was not checked (tests).
 */
export function configuredTimeZone() {
  try {
    return timeZoneFrom(process.env.TIME_ZONE);
  } catch {
    return DEFAULT_TIME_ZONE;
  }
}
