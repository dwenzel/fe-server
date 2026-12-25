/**
 * The listener guard and the address allowlist of the backend API.
 */
import { describe, test, expect, jest } from '@jest/globals';
import { createListenerGuard, createAddressAllowlist } from '../../../src/middleware/backendAccess.js';
import { backendAccessFrom } from '../../../src/config/backend-access.js';

const response = () => {
  const res = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  return res;
};

const run = (middleware, req) => {
  const res = response();
  const next = jest.fn();
  middleware(req, res, next);
  return { res, next };
};

describe('Listener guard', () => {
  const guard = createListenerGuard({ backendPort: 8081, apiVersion: 'v1' });
  const on = (localPort, path) => ({ path, socket: { localPort } });

  test('is not needed without a backend port', () => {
    expect(createListenerGuard({ backendPort: null, apiVersion: 'v1' })).toBeNull();
  });

  test('backend paths answer 404 on the public port', () => {
    for (const path of ['/api/v1/backend', '/api/v1/backend/pages', '/api/v1/backend/files/abc']) {
      const { res, next } = run(guard, on(8080, path));
      expect(res.status).toHaveBeenCalledWith(404);
      expect(next).not.toHaveBeenCalled();
    }
  });

  test('other paths pass on the public port', () => {
    for (const path of ['/', '/about', '/api/v1/health', '/api/v1/query/news', '/api/v1/backendish']) {
      expect(run(guard, on(8080, path)).next).toHaveBeenCalled();
    }
  });

  test('the backend port serves the backend API and the health endpoint only', () => {
    expect(run(guard, on(8081, '/api/v1/backend/pages')).next).toHaveBeenCalled();
    expect(run(guard, on(8081, '/api/v1/health')).next).toHaveBeenCalled();
    for (const path of ['/', '/about', '/api/v1/version', '/api/v1/query/news']) {
      expect(run(guard, on(8081, path)).res.status).toHaveBeenCalledWith(404);
    }
  });
});

describe('Address allowlist', () => {
  const { allowed } = backendAccessFrom({ BACKEND_ALLOWED_ADDRESSES: '10.0.0.0/8,127.0.0.1,::1' }, { port: 8080, host: '0.0.0.0' });
  const allowlist = createAddressAllowlist(allowed);

  test('is not needed without addresses', () => {
    expect(createAddressAllowlist(null)).toBeNull();
  });

  test('allowed addresses pass', () => {
    expect(run(allowlist, { ip: '10.1.2.3' }).next).toHaveBeenCalled();
    expect(run(allowlist, { ip: '::1' }).next).toHaveBeenCalled();
  });

  test('an IPv4 address mapped into IPv6 is checked as IPv4', () => {
    expect(run(allowlist, { ip: '::ffff:127.0.0.1' }).next).toHaveBeenCalled();
  });

  test('other addresses answer 403', () => {
    for (const ip of ['203.0.113.7', '2001:db8::1', '::ffff:203.0.113.7']) {
      const { res, next } = run(allowlist, { ip });
      expect(res.status).toHaveBeenCalledWith(403);
      expect(next).not.toHaveBeenCalled();
    }
  });
});
