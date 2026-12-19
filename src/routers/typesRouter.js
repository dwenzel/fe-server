/**
 * Read-only endpoints for type definitions.
 * Definitions are provided with the frontend's templates; there is no way to write them through the API.
 */
import { Router } from 'express';
import { TypeRegistry, KINDS } from '../services/types/type-registry.js';

/**
 * @param {TypeRegistry} typeRegistry
 * @returns {Router}
 */
export function createTypesRouter(typeRegistry) {
  const router = Router();

  // List of all definitions, optionally of one kind
  router.get('/', (req, res) => {
    const { kind } = req.query;
    if (kind !== undefined && !KINDS.includes(kind)) {
      return res.status(400).json({ error: `kind must be one of: ${KINDS.join(', ')}` });
    }
    res.status(200).json(typeRegistry.list(kind));
  });

  // A single definition including its schema
  router.get('/:kind/:name', (req, res) => {
    const { kind, name } = req.params;
    const type = KINDS.includes(kind) ? typeRegistry.get(kind, name) : null;
    if (!type) {
      return res.status(404).json({ error: `Type definition not found: ${kind}/${name}` });
    }
    res.status(200).json(TypeRegistry.describe(type));
  });

  return router;
}

export default createTypesRouter;
