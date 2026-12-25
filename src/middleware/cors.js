/**
 * Cross-origin access for public reads only: GET and HEAD (and their preflight) outside the
 * backend API, for the configured origins, without credentials. Requests under
 * /api/<version>/backend never get CORS headers, so browsers on other origins cannot use the
 * backend API, whatever key they hold.
 */
import cors from 'cors';

/**
 * @param {{ enabled: boolean, origins: '*'|string[] }} settings - from config/cors.js
 * @param {string} apiVersion - such as v1
 * @returns {import('express').RequestHandler|null} null with CORS turned off
 */
export function createCors(settings, apiVersion) {
  if (!settings.enabled) {
    return null;
  }
  const handler = cors({
    origin: settings.origins,
    methods: ['GET', 'HEAD'],
    credentials: false
  });
  const backend = `/api/${apiVersion}/backend`;
  return (req, res, next) => {
    if (req.path === backend || req.path.startsWith(`${backend}/`)) {
      return next();
    }
    return handler(req, res, next);
  };
}
