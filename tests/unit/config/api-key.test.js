/**
 * The API key has no built-in default; the server does not start without one outside tests.
 */
import { describe, test, expect } from '@jest/globals';
import { apiKeyFrom, apiKeyProblem } from '../../../src/config/api-key.js';

describe('API key setting', () => {
  test('the configured key is used as it is', () => {
    expect(apiKeyFrom({ API_KEY: 's3cret' })).toBe('s3cret');
  });

  test('a missing or blank key is no key, not a built-in one', () => {
    expect(apiKeyFrom({})).toBeNull();
    expect(apiKeyFrom({ API_KEY: '' })).toBeNull();
    expect(apiKeyFrom({ API_KEY: '   ' })).toBeNull();
  });

  test('without a key the server does not start, and the message names the setting', () => {
    expect(apiKeyProblem({})).toMatch(/^API_KEY: is required/);
    expect(apiKeyProblem({ NODE_ENV: 'production', API_KEY: ' ' })).toMatch(/^API_KEY/);
  });

  test('with a key, or in the test environment, it starts', () => {
    expect(apiKeyProblem({ API_KEY: 's3cret' })).toBeNull();
    expect(apiKeyProblem({ NODE_ENV: 'test' })).toBeNull();
  });
});
