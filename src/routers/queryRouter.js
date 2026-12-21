/**
 * Public query of independent items and of pages by type, with the filters, ordering, limit and
 * offset of a selection, given as query parameters:
 *
 *   GET /api/v1/query/items?type=news&eq.category=sport&order=-date&limit=10
 *   GET /api/v1/query/pages?type=article&below=<page id>&from.date=2026-01-01
 *
 *   eq.<property>=v            equals
 *   in.<property>=a&in.<property>=b   one of
 *   from.<property>=v, to.<property>=v   inclusive range
 *   order=-date,title          ascending, or descending with a leading minus
 *   limit, offset              limit defaults to DEFAULT_LIMIT and is at most MAX_LIMIT
 *   type=article,event         several types
 *   locale=de-DE               pages only: pages with this effective locale
 */
import { Router } from 'express';
import { checkSelection, SELECTION_SCHEMA_ID } from '../services/content/selections.js';
import { toViolations } from '../services/types/type-registry.js';
import { canonicalLocale } from '../services/content/locales.js';

export const DEFAULT_LIMIT = 20;
export const MAX_LIMIT = 100;

const KIND_OF_PICK = { items: 'item', pages: 'page' };

function asList(value) {
  return Array.isArray(value) ? value : [value];
}

function parseCount(value, name, violations, { fallback, max }) {
  if (value === undefined) {
    return fallback;
  }
  if (Array.isArray(value) || !/^\d+$/.test(value)) {
    violations.push({ location: name, message: `${name} must be a whole number` });
    return fallback;
  }
  const number = Number(value);
  if (max !== undefined && number > max) {
    violations.push({ location: name, message: `${name} must be at most ${max}` });
  }
  return number;
}

/**
 * Builds a selection from query parameters.
 * @returns {{ selection: Object, violations: Array }}
 */
export function selectionFromQuery(pick, query) {
  const violations = [];
  const names = typeof query.type === 'string' ? [...new Set(query.type.split(',').map(name => name.trim()).filter(Boolean))] : [];
  const selection = { pick, type: names.length > 1 ? names : names[0] };
  const ranges = new Map();
  const filter = [];

  for (const [key, value] of Object.entries(query)) {
    const match = /^(eq|in|from|to)\.(.+)$/.exec(key);
    if (!match) {
      if (!['type', 'order', 'limit', 'offset', 'below'].includes(key) && !(key === 'locale' && pick === 'pages')) {
        violations.push({ location: key, message: `unknown parameter "${key}"` });
      }
      continue;
    }
    const [, way, property] = match;
    if (way === 'in') {
      filter.push({ property, in: asList(value) });
    } else if (Array.isArray(value)) {
      violations.push({ location: key, message: `${key} may be given once` });
    } else if (way === 'eq') {
      filter.push({ property, equals: value });
    } else {
      if (!ranges.has(property)) {
        ranges.set(property, { property });
        filter.push(ranges.get(property));
      }
      ranges.get(property)[way] = value;
    }
  }
  if (filter.length) {
    selection.filter = filter;
  }

  if (query.order !== undefined) {
    selection.order = asList(query.order).join(',').split(',').filter(Boolean).map(entry => (
      entry.startsWith('-') ? { property: entry.slice(1), direction: 'desc' } : { property: entry, direction: 'asc' }
    ));
  }
  selection.limit = parseCount(query.limit, 'limit', violations, { fallback: DEFAULT_LIMIT, max: MAX_LIMIT });
  selection.offset = parseCount(query.offset, 'offset', violations, { fallback: 0 });
  if (query.below !== undefined) {
    selection.below = query.below;
  }
  return { selection, violations };
}

/**
 * @param {import('../services/content/selections.js').SelectionResolver} resolver
 * @param {import('../services/types/type-registry.js').TypeRegistry} typeRegistry
 */
export function createQueryRouter(resolver, typeRegistry) {
  const router = Router();

  const query = (pick) => async (req, res) => {
    const kind = KIND_OF_PICK[pick];
    const names = typeof req.query.type === 'string' ? req.query.type.split(',').map(name => name.trim()).filter(Boolean) : [];
    if (!names.length) {
      return res.status(400).json({ error: 'Invalid query', violations: [{ location: 'type', message: 'type is required' }] });
    }
    const undefinedName = names.find(name => !typeRegistry.has(kind, name));
    if (undefinedName !== undefined) {
      return res.status(404).json({ error: `undefined ${kind} type "${undefinedName}"` });
    }

    const { selection, violations } = selectionFromQuery(pick, req.query);
    if (!violations.length) {
      if (!typeRegistry.ajv.validate(SELECTION_SCHEMA_ID, selection)) {
        violations.push(...toViolations(typeRegistry.ajv.errors).map(v => ({ location: v.location.replace(/^\//, ''), message: v.message })));
      } else {
        violations.push(...checkSelection(selection, typeRegistry, '').map(v => ({ location: v.location.replace(/^\//, ''), message: v.message })));
      }
    }
    let locale;
    if (pick === 'pages' && req.query.locale !== undefined) {
      locale = canonicalLocale(req.query.locale);
      if (locale === null) {
        violations.push({ location: 'locale', message: 'locale must be a language with an optional script and region, e.g. de-DE' });
      }
    }
    if (violations.length) {
      return res.status(400).json({ error: 'Invalid query', violations });
    }

    const result = await resolver.resolve(selection, locale === undefined ? undefined : { locale });
    res.status(200).json({ total: result.total, offset: selection.offset, limit: selection.limit, entries: result.entries });
  };

  router.get('/items', query('items'));
  router.get('/pages', query('pages'));
  return router;
}
