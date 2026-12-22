/**
 * Selections pick independent items, or pages, by type, filter and order.
 *
 * A selection:
 *   {
 *     "pick": "items" | "pages",
 *     "type": "news",                       // or ["news", "event"]; each includes the types derived from it
 *     "ids": ["<id>", ...],                 // the entries to pick, in this order; type, filters and below
 *                                           // restrict them, an order replaces the listed order
 *     "filter": [                           // every filter must hold
 *       { "property": "category", "equals": "sport" },
 *       { "property": "category", "in": ["sport", "culture"] },
 *       { "property": "date", "from": "2026-01-01", "to": "2026-12-31" },  // inclusive, either bound optional
 *       { "property": "date", "from": { "today": 0 } }   // a bound relative to the day of delivery
 *     ],
 *     "order": [{ "property": "date", "direction": "desc" }],
 *     "limit": 5,
 *     "offset": 0,
 *     "below": "<page id>"                  // pages only: limit to the pages below this page
 *   }
 *
 * A selection states a type, ids or both. A property names a property of the data, nested
 * properties separated by dots. A filter on a property that holds a list holds if one of its
 * values matches. Listed ids the repository does not hold are left out.
 */

import { configuredTimeZone } from '../../config/time.js';

export const SELECTION_SCHEMA_ID = 'selection';

export const SELECTION_SCHEMA = {
  $id: SELECTION_SCHEMA_ID,
  type: 'object',
  required: ['pick'],
  anyOf: [{ required: ['type'] }, { required: ['ids'] }],
  additionalProperties: false,
  $defs: {
    // A date relative to the day of delivery: today plus a whole number of days
    relativeDate: {
      type: 'object',
      required: ['today'],
      additionalProperties: false,
      properties: { today: { type: 'integer' } }
    }
  },
  properties: {
    pick: { enum: ['items', 'pages'] },
    type: {
      oneOf: [
        { type: 'string', minLength: 1 },
        { type: 'array', minItems: 1, uniqueItems: true, items: { type: 'string', minLength: 1 } }
      ]
    },
    ids: { type: 'array', minItems: 1, uniqueItems: true, items: { type: 'string', format: 'uuid' } },
    filter: {
      type: 'array',
      items: {
        type: 'object',
        required: ['property'],
        additionalProperties: false,
        properties: {
          property: { type: 'string', minLength: 1 },
          equals: { type: ['string', 'number', 'boolean'] },
          in: { type: 'array', minItems: 1, items: { type: ['string', 'number', 'boolean'] } },
          from: { anyOf: [{ type: ['string', 'number'] }, { $ref: '#/$defs/relativeDate' }] },
          to: { anyOf: [{ type: ['string', 'number'] }, { $ref: '#/$defs/relativeDate' }] }
        }
      }
    },
    order: {
      type: 'array',
      items: {
        type: 'object',
        required: ['property'],
        additionalProperties: false,
        properties: {
          property: { type: 'string', minLength: 1 },
          direction: { enum: ['asc', 'desc'] }
        }
      }
    },
    limit: { type: 'integer', minimum: 0 },
    offset: { type: 'integer', minimum: 0 },
    below: { type: 'string', format: 'uuid' }
  }
};

const KIND_OF_PICK = { items: 'item', pages: 'page' };

/** The type names of a selection: its type, its list of types, or none. */
export function typeNamesOf(selection) {
  if (selection.type === undefined) {
    return [];
  }
  return Array.isArray(selection.type) ? selection.type : [selection.type];
}

const PLAIN_KIND = { string: 'string', number: 'number', integer: 'number', boolean: 'boolean' };

/**
 * The kind of plain value that a data property holds in content of a type, as the schemas of the
 * type declare it: string, number or boolean. Null if a schema declares something else, or none
 * declares the property, so that it may hold any value.
 * @param {Array<Object>} schemas - the schemas of a type and its ancestors
 * @param {string} property - a data property, nested ones separated by dots
 * @returns {'string'|'number'|'boolean'|null}
 */
export function plainKindOf(schemas, property) {
  let kind = null;
  for (const schema of schemas) {
    let declared = schema;
    for (const key of property.split('.')) {
      declared = declared && declared.properties ? declared.properties[key] : undefined;
    }
    if (declared === undefined) {
      continue;
    }
    const plain = declared && typeof declared.type === 'string' ? PLAIN_KIND[declared.type] : undefined;
    if (!plain || (kind && kind !== plain)) {
      return null;
    }
    kind = plain;
  }
  return kind;
}

/**
 * The names of the top-level data properties that a type declares as selections.
 * @param {Array<Object>} schemas - the schemas of a type and its ancestors
 * @returns {Array<string>}
 */
export function selectionProperties(schemas) {
  const names = new Set();
  for (const schema of schemas) {
    for (const [name, property] of Object.entries((schema && schema.properties) || {})) {
      if (property && property.$ref === SELECTION_SCHEMA_ID) {
        names.add(name);
      }
    }
  }
  return [...names];
}

/**
 * Checks what the schema cannot: that the picked type exists, that each filter compares in
 * exactly one way, and that only page selections are limited to a branch.
 * Expects a selection that is valid against SELECTION_SCHEMA.
 *
 * @param {Object} selection
 * @param {import('../types/type-registry.js').TypeRegistry} typeRegistry
 * @param {string} location - location of the selection in the submitted document
 * @returns {Array<{location: string, message: string}>}
 */
export function checkSelection(selection, typeRegistry, location) {
  const violations = [];
  const kind = KIND_OF_PICK[selection.pick];
  const listed = Array.isArray(selection.type);
  typeNamesOf(selection).forEach((name, index) => {
    if (!typeRegistry.has(kind, name)) {
      violations.push({ location: listed ? `${location}/type/${index}` : `${location}/type`, message: `undefined ${kind} type "${name}"` });
    }
  });
  (selection.filter || []).forEach((filter, index) => {
    const ways = ['equals', 'in'].filter(way => filter[way] !== undefined);
    if (filter.from !== undefined || filter.to !== undefined) {
      ways.push('range');
    }
    if (ways.length !== 1) {
      violations.push({
        location: `${location}/filter/${index}`,
        message: 'a filter compares in exactly one way: equals, in, or a range with from and/or to'
      });
    }
  });
  if (selection.below !== undefined && selection.pick !== 'pages') {
    violations.push({ location: `${location}/below`, message: 'only a selection of pages can be limited to the pages below a page' });
  }
  return violations;
}

/**
 * Checks every selection in the data of an item or page of the given type.
 * @returns {Array<{location: string, message: string}>}
 */
export function checkSelectionsInData(type, data, typeRegistry, dataLocation) {
  if (!type || !data || typeof data !== 'object') {
    return [];
  }
  return (type.selections || [])
    .filter(name => data[name] !== undefined)
    .flatMap(name => checkSelection(data[name], typeRegistry, `${dataLocation}/${name}`));
}

/* ------------------------------------------------------------------------------------------------
 * Resolution
 * ---------------------------------------------------------------------------------------------- */

const TYPE_RANK = { number: 0, string: 1, boolean: 2 };

function valueAt(data, property) {
  let value = data;
  for (const key of property.split('.')) {
    if (value === null || typeof value !== 'object') {
      return undefined;
    }
    value = value[key];
  }
  return value;
}

/** A filter value given as text (from a query string) takes the type of the stored value. */
function alike(expected, sample) {
  if (typeof expected !== 'string') {
    return expected;
  }
  if (typeof sample === 'number' && expected.trim() !== '' && !Number.isNaN(Number(expected))) {
    return Number(expected);
  }
  if (typeof sample === 'boolean' && (expected === 'true' || expected === 'false')) {
    return expected === 'true';
  }
  return expected;
}

/**
 * Orders two values: numbers numerically, strings by code point (so ISO dates in time order),
 * false before true; values of different types by type; missing values last.
 */
export function compareValues(a, b) {
  const missingA = a === undefined || a === null;
  const missingB = b === undefined || b === null;
  if (missingA || missingB) {
    return missingA === missingB ? 0 : (missingA ? 1 : -1);
  }
  const rankA = TYPE_RANK[typeof a] ?? 3;
  const rankB = TYPE_RANK[typeof b] ?? 3;
  if (rankA !== rankB) {
    return rankA - rankB;
  }
  if (rankA === 3) {
    return 0;
  }
  return a < b ? -1 : (a > b ? 1 : 0);
}

function holds(filter, data) {
  const stored = valueAt(data, filter.property);
  const values = Array.isArray(stored) ? stored : [stored];
  return values.some(value => {
    if (value === undefined || value === null) {
      return false;
    }
    if (filter.equals !== undefined) {
      return value === alike(filter.equals, value);
    }
    if (filter.in !== undefined) {
      return filter.in.some(candidate => value === alike(candidate, value));
    }
    if (filter.from !== undefined) {
      const from = alike(filter.from, value);
      if (typeof from !== typeof value || compareValues(value, from) < 0) {
        return false;
      }
    }
    if (filter.to !== undefined) {
      const to = alike(filter.to, value);
      if (typeof to !== typeof value || compareValues(value, to) > 0) {
        return false;
      }
    }
    return true;
  });
}

/**
 * Filters, orders and pages candidates. With ids, only the listed candidates, in the listed order
 * unless the selection states an ordering.
 * @param {Array<{id: string, data: Object}>} candidates
 * @returns {{ total: number, entries: Array }}
 */
/** The date of an instant in a time zone, plus a number of days, as YYYY-MM-DD. */
function dateIn(now, timeZone, days) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: 'numeric', day: 'numeric' })
    .formatToParts(now)
    .map(part => [part.type, part.value]));
  return new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day) + days)).toISOString().slice(0, 10);
}

const isRelative = bound => bound !== null && typeof bound === 'object';

/**
 * A selection whose range bounds relative to the day of delivery ({ today: <days> }) are replaced
 * by fixed ones for the given time. A lower bound becomes the date (YYYY-MM-DD), so dates and
 * date-times of that day and later compare greater or equal; an upper bound becomes the date
 * followed by "~", which sorts after every character a date or date-time continues with, so every
 * value of that day compares less and the next day greater.
 * @param {Object} selection - a valid selection; not changed
 * @param {Date} now
 * @param {string} timeZone - an IANA time zone, the day of delivery is taken in it
 * @returns {Object} a copy with fixed bounds, or the selection itself if it has no relative bound
 */
export function resolveRelativeBounds(selection, now, timeZone) {
  const filters = selection.filter || [];
  if (!filters.some(filter => isRelative(filter.from) || isRelative(filter.to))) {
    return selection;
  }
  return {
    ...selection,
    filter: filters.map(filter => {
      const resolved = { ...filter };
      if (isRelative(filter.from)) {
        resolved.from = dateIn(now, timeZone, filter.from.today);
      }
      if (isRelative(filter.to)) {
        resolved.to = `${dateIn(now, timeZone, filter.to.today)}~`;
      }
      return resolved;
    })
  };
}

export function applySelection(selection, candidates) {
  const filters = selection.filter || [];
  const order = selection.order || [];
  const listed = selection.ids === undefined ? null : new Map(selection.ids.map((id, index) => [id, index]));
  const matches = candidates
    .filter(candidate => listed === null || listed.has(candidate.id))
    .filter(candidate => filters.every(filter => holds(filter, candidate.data || {})))
    .sort((a, b) => {
      if (listed !== null && order.length === 0) {
        return listed.get(a.id) - listed.get(b.id);
      }
      for (const { property, direction } of order) {
        const result = compareValues(valueAt(a.data || {}, property), valueAt(b.data || {}, property));
        if (result !== 0) {
          const missing = valueAt(a.data || {}, property) == null || valueAt(b.data || {}, property) == null;
          return direction === 'desc' && !missing ? -result : result;
        }
      }
      return a.id < b.id ? -1 : (a.id > b.id ? 1 : 0);
    });
  const offset = selection.offset || 0;
  const end = selection.limit === undefined ? undefined : offset + selection.limit;
  return { total: matches.length, entries: matches.slice(offset, end) };
}

/**
 * Resolves selections against the stored content.
 */
export class SelectionResolver {
  /**
   * @param {import('../types/type-registry.js').TypeRegistry} typeRegistry
   * @param {import('./content-store.js').ContentStore} contentStore - its repository picks the content
   * @param {Object} pageSource - { pathOf(id) }, gives each picked page its path
   * @param {Object} [options]
   * @param {function(): Date} [options.clock] - the current time, for bounds relative to the day of delivery
   * @param {function(): string} [options.timeZone] - the time zone the day is taken in; default the configured one
   */
  constructor(typeRegistry, contentStore, pageSource, { clock = () => new Date(), timeZone = configuredTimeZone } = {}) {
    this.typeRegistry = typeRegistry;
    this.contentStore = contentStore;
    this.pageSource = pageSource;
    this.clock = clock;
    this.timeZone = timeZone;
  }

  /**
   * @param {Object} selection - a valid selection
   * @param {{ id?: string, locale?: string }} [holder] - the page the selection is delivered in: a
   *   selection of pages does not pick it, and keeps to its locale if it has one, unless it lists
   *   ids (the publisher chose the language version of listed pages). The public query passes only
   *   a locale.
   * @returns {Promise<{ total: number, entries: Array }>}
   */
  async resolve(selection, holder) {
    // Relative bounds are resolved once, so the count and the entries use the same day
    const fixed = resolveRelativeBounds(selection, this.clock(), this.timeZone());
    return fixed.pick === 'pages' ? this.resolvePages(fixed, holder) : this.resolveItems(fixed);
  }

  /** The selected types and every type derived from one of them; without a type, every type of the kind. */
  typesOf(kind, names) {
    if (names === undefined) {
      return this.typeRegistry.list(kind).map(type => type.name);
    }
    const wanted = Array.isArray(names) ? names : [names];
    return this.typeRegistry.list(kind)
      .map(type => type.name)
      .filter(typeName => wanted.some(name => this.typeRegistry.isA(kind, typeName, name)));
  }

  /**
   * The kinds of plain value of the properties a selection filters and orders by, for each property
   * that every picked type declares as the same kind. A repository may use them to compare values
   * directly, with an index; the result is the same as without them.
   * @returns {Object<string, 'string'|'number'|'boolean'>}
   */
  plainKindsOf(kind, types, selection) {
    const properties = new Set([...(selection.filter || []), ...(selection.order || [])].map(entry => entry.property));
    const kinds = {};
    for (const property of properties) {
      const found = new Set(types.map(name => plainKindOf(this.typeRegistry.get(kind, name).schemas, property)));
      const [only] = found;
      if (found.size === 1 && only) {
        kinds[property] = only;
      }
    }
    return kinds;
  }

  async resolveItems(selection) {
    const types = this.typesOf('item', selection.type);
    const result = await this.contentStore.repository.selectItems(selection, types, this.plainKindsOf('item', types, selection));
    return {
      total: result.total,
      entries: await Promise.all(result.entries.map(async item => ({
        ...item,
        slots: await this.contentStore.publicSlots('item', item.id)
      })))
    };
  }

  async resolvePages(selection, holder) {
    const types = this.typesOf('page', selection.type);
    const options = {};
    if (holder && holder.id !== undefined) {
      options.exclude = holder.id;
    }
    if (holder && holder.locale !== undefined && selection.ids === undefined) {
      options.locale = holder.locale;
    }
    const result = await this.contentStore.repository.selectPages(selection, types, this.plainKindsOf('page', types, selection), options);
    return {
      total: result.total,
      entries: await Promise.all(result.entries.map(async page => ({
        id: page.id,
        type: page.type === undefined ? 'default' : page.type,
        data: page.data === undefined ? {} : page.data,
        metadata: page.metadata === undefined ? {} : page.metadata,
        path: await this.pageSource.pathOf(page.id)
      })))
    };
  }
}
