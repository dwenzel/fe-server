/**
 * The API key has no built-in default; the server does not start without one outside tests.
 */
import { describe, test, expect } from '@jest/globals';
import { apiKeyFrom, apiKeyProblem, MIN_API_KEY_LENGTH } from '../../../src/config/api-key.js';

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

  test('with a key of the minimum length, or in the test environment, it starts', () => {
    expect(MIN_API_KEY_LENGTH).toBe(32);
    expect(apiKeyProblem({ API_KEY: 'k'.repeat(32) })).toBeNull();
    expect(apiKeyProblem({ NODE_ENV: 'production', API_KEY: 'k'.repeat(64) })).toBeNull();
    expect(apiKeyProblem({ NODE_ENV: 'test' })).toBeNull();
  });

  test('a key shorter than 32 characters does not start the server outside tests', () => {
    expect(apiKeyProblem({ API_KEY: 'k'.repeat(31) })).toMatch(/^API_KEY: must have at least 32 characters, it has 31/);
    expect(apiKeyProblem({ NODE_ENV: 'production', API_KEY: 's3cret' })).toMatch(/it has 6; generate one/);
  });

  test('the message about a short key does not contain the key', () => {
    const key = 'short-but-secret-value';
    expect(apiKeyProblem({ API_KEY: key })).not.toContain(key);
  });

  test('in the test environment a short key is accepted', () => {
    expect(apiKeyProblem({ NODE_ENV: 'test', API_KEY: 'test-api-key' })).toBeNull();
  });
});
