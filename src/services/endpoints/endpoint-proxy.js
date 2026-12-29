/**
 * Forwards requests for configured endpoints to their source and keeps the answers
 * (see config/endpoints.js for the settings).
 *
 * - An answer with status 200 is kept per endpoint and query string. Within the lifetime it is
 *   returned without asking the source (HIT).
 * - After the lifetime it is still returned (STALE), and the source is asked once in the
 *   background; the answer is replaced on success and kept on failure.
 * - Without a usable answer the request waits for the source (MISS). Concurrent requests for the
 *   same key share one source request.
 * - Only Accept and Accept-Language are passed on, redirects are not followed, and only JSON
 *   answers within the size limit are returned. A failing source gives 502, or 504 on a timeout.
 */

/** A source that did not give a usable answer. */
export class SourceFailure extends Error {
  constructor(message, { timeout = false } = {}) {
    super(message);
    this.name = 'SourceFailure';
    this.timeout = timeout;
  }
}

const PASSED_HEADERS = ['accept', 'accept-language'];

/** Whether a content type is JSON: application/json or a type ending in +json. */
export function isJson(contentType) {
  const type = String(contentType || '').split(';')[0].trim().toLowerCase();
  return type === 'application/json' || type.endsWith('+json');
}

/**
 * The address of the source for a request: the endpoint's address with the request's query
 * parameters appended in their order.
 * @param {string} address - absolute address, may have its own query
 * @param {string} rawQuery - the request's query string without "?", may be empty
 */
export function sourceAddress(address, rawQuery) {
  const url = new URL(address);
  for (const [key, value] of new URLSearchParams(rawQuery)) {
    url.searchParams.append(key, value);
  }
  return url.href;
}

export class EndpointProxy {
  /**
   * @param {Object} settings - from endpointsFrom(): endpoints, lifetime, staleLimit, timeout (ms), maxSize (bytes)
   * @param {Object} options
   * @param {Object} options.backend - get(key), set(key, entry)
   * @param {Function} [options.fetch]
   * @param {function(): number} [options.clock] - milliseconds
   * @param {string} [options.userAgent]
   * @param {Object} [options.logger]
   */
  constructor(settings, { backend, fetch = globalThis.fetch, clock = () => Date.now(), userAgent = 'Fortlet', logger = null }) {
    this.settings = settings;
    this.backend = backend;
    this.fetch = fetch;
    this.clock = clock;
    this.userAgent = userAgent;
    this.logger = logger;
    this.pending = new Map();
  }

  has(name) {
    return this.settings.endpoints.has(name);
  }

  /**
   * The figures of the kept answers, for the backend's cache status.
   * @returns {Promise<{ entries: number, tags: number, size: number, maxSize: number, lifetime: number }>}
   *   the backend's figures and the lifetime in seconds
   */
  async status() {
    const backend = typeof this.backend.status === 'function' ? await this.backend.status() : {};
    return { ...backend, lifetime: Math.round(this.settings.lifetime / 1000) };
  }

  /**
   * The answer for a request of a configured endpoint.
   * @param {string} name
   * @param {string} rawQuery - without "?"
   * @param {Object} [headers] - the request's headers, lower-case names
   * @returns {Promise<{ status: number, body: Buffer, contentType: string, cache: 'HIT'|'STALE'|'MISS', fresh: number }|{ status: number, error: string, cache: 'MISS', fresh: 0 }>}
   *   fresh: milliseconds the answer stays within the lifetime; 0 for a stale answer and for one
   *   that is not kept
   */
  async answer(name, rawQuery, headers = {}) {
    const key = `${name}?${rawQuery}`;
    const entry = await this.backend.get(key);
    const age = entry === undefined ? Infinity : this.clock() - entry.fetchedAt;
    if (age < this.settings.lifetime) {
      return { status: 200, body: entry.body, contentType: entry.contentType, cache: 'HIT', fresh: this.settings.lifetime - age };
    }
    if (age < this.settings.staleLimit) {
      this.shared(key, name, rawQuery, headers).catch(error => this.log(`refresh of ${key} failed: ${error.message}`));
      return { status: 200, body: entry.body, contentType: entry.contentType, cache: 'STALE', fresh: 0 };
    }
    try {
      const fresh = await this.shared(key, name, rawQuery, headers);
      return { ...fresh, cache: 'MISS', fresh: fresh.status === 200 ? this.settings.lifetime : 0 };
    } catch (error) {
      this.log(`${key}: ${error.message}`);
      return error instanceof SourceFailure && error.timeout
        ? { status: 504, error: 'The source did not answer in time', cache: 'MISS', fresh: 0 }
        : { status: 502, error: 'The source did not give a usable answer', cache: 'MISS', fresh: 0 };
    }
  }

  /** One source request per key at a time; a 200 answer is kept. */
  shared(key, name, rawQuery, headers) {
    if (!this.pending.has(key)) {
      const request = this.request(name, rawQuery, headers)
        .then(async (fresh) => {
          if (fresh.status === 200) {
            await this.backend.set(key, { body: fresh.body, contentType: fresh.contentType, fetchedAt: this.clock() });
          }
          return fresh;
        })
        .finally(() => this.pending.delete(key));
      this.pending.set(key, request);
    }
    return this.pending.get(key);
  }

  /** Asks the source. Resolves with its JSON answer, or rejects with a SourceFailure. */
  async request(name, rawQuery, headers) {
    const passed = { 'user-agent': this.userAgent };
    for (const header of PASSED_HEADERS) {
      if (headers[header] !== undefined) {
        passed[header] = headers[header];
      }
    }
    const tooLarge = new AbortController();
    let response;
    try {
      response = await this.fetch(sourceAddress(this.settings.endpoints.get(name), rawQuery), {
        headers: passed,
        redirect: 'manual',
        signal: AbortSignal.any([AbortSignal.timeout(this.settings.timeout), tooLarge.signal])
      });
    } catch (error) {
      throw new SourceFailure(`request failed: ${error.message}`, { timeout: error.name === 'TimeoutError' });
    }
    if (response.type === 'opaqueredirect' || (response.status >= 300 && response.status < 400)) {
      throw new SourceFailure(`the source redirects (${response.status})`);
    }
    if (response.status >= 500) {
      throw new SourceFailure(`the source answered ${response.status}`);
    }
    const contentType = response.headers.get('content-type');
    if (!isJson(contentType)) {
      throw new SourceFailure(`the source answered ${contentType || 'without a content type'}, not JSON`);
    }
    const body = await this.read(response, tooLarge);
    return { status: response.status, body, contentType };
  }

  /** Reads the body in chunks, aborting once it passes the size limit. */
  async read(response, tooLarge) {
    const { maxSize, timeout } = this.settings;
    if (Number(response.headers.get('content-length')) > maxSize) {
      tooLarge.abort();
      throw new SourceFailure(`the answer is larger than ${maxSize} bytes`);
    }
    const chunks = [];
    let size = 0;
    try {
      for await (const chunk of response.body) {
        size += chunk.length;
        if (size > maxSize) {
          tooLarge.abort();
          throw new SourceFailure(`the answer is larger than ${maxSize} bytes`);
        }
        chunks.push(Buffer.from(chunk));
      }
    } catch (error) {
      if (error instanceof SourceFailure) {
        throw error;
      }
      throw new SourceFailure(`reading the answer failed: ${error.message}`, { timeout: error.name === 'TimeoutError' || (timeout && error.name === 'AbortError' && !tooLarge.signal.aborted) });
    }
    return Buffer.concat(chunks);
  }

  log(message) {
    if (this.logger) {
      this.logger.warn(`Endpoint ${message}`);
    }
  }
}
