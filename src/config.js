/**
 * Application configuration
 */
import { apiKeyFrom } from './config/api-key.js';

export default {
  // Server configuration
  server: {
    port: process.env.PORT || 8080,
    host: process.env.HOST || '0.0.0.0',
    // Largest request body, e.g. 10mb; a batch of many pages needs more than a single page
    bodyLimit: process.env.BODY_LIMIT || '10mb',
    // Name of the target this server serves; a write stating another target is refused
    target: process.env.TARGET_NAME || null,
  },
  
  // API configuration
  api: {
    // No built-in key: the server does not start without API_KEY outside tests (config/api-key.js)
    key: apiKeyFrom(process.env),
    version: 'v1',
  },
  
  // Logging configuration
  logging: {
    level: process.env.LOG_LEVEL || 'info',
    format: process.env.LOG_FORMAT || 'json',
    // Log files only when set; otherwise the server logs to standard output only
    directory: process.env.LOG_DIRECTORY || null,
  },
  
  // Tests: TEST_RESET=true lets the functional tests clear all content through the reset marker.
  // Off by default, so that no other instance can be cleared that way.
  testing: {
    reset: process.env.TEST_RESET === 'true',
  },

  // Status values
  statusValues: ['Option1', 'Option2'],
};