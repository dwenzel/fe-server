/**
 * Activation of the template set
 */
import { Router } from 'express';
import { validateApiKey } from '../middleware/auth.js';

/**
 * Creates the router that activates the configured template set.
 *
 * @param {Function} activate - reads, validates and activates the configured set; resolves to
 *   `{ problems }` with every problem found, or to `{ manifest, incompatible }`: the set now active
 *   and the stored pages and items that are not valid against its type definitions
 * @returns {Router}
 */
export function createTemplateSetRouter(activate) {
  const router = Router();

  router.post('/activate', validateApiKey, async (req, res) => {
    const result = await activate();
    if (result.problems && result.problems.length) {
      return res.status(422).json({ error: 'Template set not activated', problems: result.problems });
    }
    res.status(200).json({ name: result.manifest.name, version: result.manifest.version, incompatible: result.incompatible });
  });

  return router;
}
