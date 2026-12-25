/**
 * Settings that restrict where and from where the backend API can be reached
 * (see middleware/backendAccess.js):
 *
 *   BACKEND_PORT                a port of its own for the backend API; backend paths then answer
 *                               404 on PORT. Must differ from PORT. Default: none
 *   BACKEND_HOST                address the backend port listens on; default HOST
 *   BACKEND_ALLOWED_ADDRESSES   comma-separated addresses and CIDR ranges (IPv4, IPv6); backend
 *                               requests from other client addresses answer 403. Default: none
 */
import net from 'node:net';

/**
 * Thrown when one of these settings cannot be used; names the setting.
 */
export class BackendAccessConfigurationError extends Error {
  constructor(setting, message) {
    super(`${setting}: ${message}`);
    this.name = 'BackendAccessConfigurationError';
    this.setting = setting;
  }
}

const given = value => value !== undefined && value.trim() !== '';

function port(setting, value) {
  const text = value.trim();
  if (!/^[0-9]+$/.test(text) || Number(text) < 1 || Number(text) > 65535) {
    throw new BackendAccessConfigurationError(setting, `"${value}" is not a port from 1 to 65535`);
  }
  return Number(text);
}

/**
 * The addresses and ranges of BACKEND_ALLOWED_ADDRESSES as a BlockList.
 * @param {string} value
 * @returns {{ list: net.BlockList, entries: string[] }}
 */
function allowlist(value) {
  const list = new net.BlockList();
  const entries = value.split(',').map(entry => entry.trim());
  for (const entry of entries) {
    const [address, prefix, ...rest] = entry.split('/');
    const family = net.isIP(address);
    const bits = family === 4 ? 32 : 128;
    const validPrefix = prefix === undefined || (/^[0-9]+$/.test(prefix) && Number(prefix) <= bits);
    if (!family || rest.length || !validPrefix) {
      throw new BackendAccessConfigurationError('BACKEND_ALLOWED_ADDRESSES', `"${entry}" is not an address or a CIDR range`);
    }
    const type = family === 4 ? 'ipv4' : 'ipv6';
    if (prefix === undefined) {
      list.addAddress(address, type);
    } else {
      list.addSubnet(address, Number(prefix), type);
    }
  }
  return { list, entries };
}

/**
 * The backend access settings of an environment.
 * @param {Object} env - e.g. process.env
 * @param {{ port: number|string, host: string }} server - PORT and HOST of the server
 * @returns {{ port: number|null, host: string, allowed: net.BlockList|null, allowedEntries: string[] }}
 * @throws {BackendAccessConfigurationError}
 */
export function backendAccessFrom(env, server) {
  let backendPort = null;
  if (given(env.BACKEND_PORT)) {
    backendPort = port('BACKEND_PORT', env.BACKEND_PORT);
    if (backendPort === Number(server.port)) {
      throw new BackendAccessConfigurationError('BACKEND_PORT', `${backendPort} is also PORT; the backend API needs a port of its own`);
    }
  }
  const host = given(env.BACKEND_HOST) ? env.BACKEND_HOST.trim() : server.host;
  if (given(env.BACKEND_HOST) && backendPort === null) {
    throw new BackendAccessConfigurationError('BACKEND_HOST', 'is set without BACKEND_PORT');
  }
  const { list, entries } = given(env.BACKEND_ALLOWED_ADDRESSES)
    ? allowlist(env.BACKEND_ALLOWED_ADDRESSES)
    : { list: null, entries: [] };
  return { port: backendPort, host, allowed: list, allowedEntries: entries };
}
