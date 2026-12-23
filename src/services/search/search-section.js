/**
 * The search section of a set manifest: what goes into the search index.
 *
 *   "search": {
 *     "results": "search-results",          page type of results pages (optional)
 *     "filters": ["category"],              named filter fields a query may use besides type and section
 *     "pages": {                            page types whose pages get a document
 *       "article": {
 *         "fields":   { "teaser": "summary", "category": "category" },
 *         "returned": ["date"],             fields returned with each hit
 *         "files":    ["downloads.file"]    fields that refer to files whose text is indexed
 *       }
 *     },
 *     "items": {                            item types: their text goes into the page that holds them;
 *       "text": { "fields": { "headline": "text", "bodytext": "text" } }   independent ones get a document
 *     }
 *   }
 *
 * Field paths are dotted paths within the content's `data`; a path that passes a list applies to each
 * of its entries. Each mapped field fills one index field: title, text, summary, date, image or a named
 * filter. Several fields may fill text; the others are filled by one field each.
 */

export const INDEX_FIELDS = ['title', 'text', 'summary', 'date', 'image'];

/** Names a filter cannot take: index fields, fields of every document and query parameters. */
const RESERVED_NAMES = [...INDEX_FIELDS, 'id', 'kind', 'type', 'locale', 'address', 'section', 'q', 'page', 'size'];

const SECTION_KEYS = ['results', 'filters', 'pages', 'items'];
const DECLARATION_KEYS = ['fields', 'returned', 'files'];
const KIND_OF_GROUP = { pages: 'page', items: 'item' };

const FILTER_NAME = /^[a-z][a-zA-Z0-9]*$/;
const PATH = /^[a-zA-Z_][a-zA-Z0-9_-]*(\.[a-zA-Z_][a-zA-Z0-9_-]*)*$/;

const isPlainObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = value => typeof value === 'string' && value.trim() !== '';

function checkPaths(prefix, value) {
  if (!Array.isArray(value)) {
    return [`${prefix} must be a list of field paths`];
  }
  return value.filter(path => typeof path !== 'string' || !PATH.test(path))
    .map(path => `${prefix}: "${path}" is not a field path`);
}

function checkDeclaration(prefix, declaration, filters) {
  if (!isPlainObject(declaration)) {
    return [`${prefix} must be an object with fields`];
  }
  const problems = [];
  for (const key of Object.keys(declaration).filter(key => !DECLARATION_KEYS.includes(key))) {
    problems.push(`${prefix} has the unknown key "${key}"; known are ${DECLARATION_KEYS.join(', ')}`);
  }
  if (!isPlainObject(declaration.fields) || Object.keys(declaration.fields).length === 0) {
    problems.push(`${prefix}: fields must map at least one field path to an index field`);
  } else {
    const filled = new Map();
    for (const [path, indexField] of Object.entries(declaration.fields)) {
      if (!PATH.test(path)) {
        problems.push(`${prefix}: "${path}" is not a field path`);
      }
      if (!INDEX_FIELDS.includes(indexField) && !filters.includes(indexField)) {
        problems.push(`${prefix}: field ${path} fills the unknown index field "${indexField}"; known are ${[...INDEX_FIELDS, ...filters].join(', ')}`);
        continue;
      }
      if (indexField !== 'text' && filled.has(indexField)) {
        problems.push(`${prefix}: the index field ${indexField} is filled by both ${filled.get(indexField)} and ${path}`);
      }
      filled.set(indexField, path);
    }
  }
  if (declaration.returned !== undefined) {
    problems.push(...checkPaths(`${prefix}: returned`, declaration.returned));
  }
  if (declaration.files !== undefined) {
    problems.push(...checkPaths(`${prefix}: files`, declaration.files));
  }
  return problems;
}

/**
 * Checks the shape of the manifest entry `search`, without the types.
 * @param {*} section
 * @returns {Array<string>} problems
 */
export function checkSearchSection(section) {
  const prefix = 'manifest entry "search"';
  if (!isPlainObject(section)) {
    return [`${prefix} must be an object`];
  }
  const problems = [];
  for (const key of Object.keys(section).filter(key => !SECTION_KEYS.includes(key))) {
    problems.push(`${prefix} has the unknown key "${key}"; known are ${SECTION_KEYS.join(', ')}`);
  }
  if (section.results !== undefined && !isText(section.results)) {
    problems.push(`${prefix}: results must name a page type`);
  }
  let filters = [];
  if (section.filters !== undefined) {
    if (!Array.isArray(section.filters)) {
      problems.push(`${prefix}: filters must be a list of names`);
    } else {
      const seen = new Set();
      for (const name of section.filters) {
        if (typeof name !== 'string' || !FILTER_NAME.test(name)) {
          problems.push(`${prefix}: the filter name "${name}" must start with a lower case letter and hold only letters and digits`);
        } else if (RESERVED_NAMES.includes(name)) {
          problems.push(`${prefix}: the filter name "${name}" is reserved`);
        } else if (seen.has(name)) {
          problems.push(`${prefix}: the filter "${name}" is named twice`);
        } else {
          filters.push(name);
        }
        seen.add(name);
      }
    }
  }
  let declared = 0;
  for (const group of Object.keys(KIND_OF_GROUP)) {
    if (section[group] === undefined) {
      continue;
    }
    if (!isPlainObject(section[group])) {
      problems.push(`${prefix}: ${group} must be an object of type names and declarations`);
      continue;
    }
    for (const [name, declaration] of Object.entries(section[group])) {
      declared += 1;
      problems.push(...checkDeclaration(`${prefix}: ${KIND_OF_GROUP[group]} type ${name}`, declaration, filters));
    }
  }
  if (declared === 0) {
    problems.push(`${prefix} names no page or item type`);
  }
  return problems;
}

/**
 * The schemas that describe the value at a position, following lists and combinations.
 */
function expand(schema) {
  if (!isPlainObject(schema)) {
    return [];
  }
  const combined = [...(schema.allOf || []), ...(schema.anyOf || []), ...(schema.oneOf || [])];
  const own = schema.type === 'array' || schema.items !== undefined
    ? expand(Array.isArray(schema.items) ? { anyOf: schema.items } : schema.items)
    : [schema];
  return [...own, ...combined.flatMap(expand)];
}

/**
 * Whether the schemas of a type define a field path. A path is defined when each of its parts is a
 * declared property at its level; a level whose schemas declare no properties at all is open and
 * defines every path below it.
 * @param {Array<Object>} schemas - the type's schema and those of its bases
 * @param {string} path - dotted path within the data
 */
export function definesField(schemas, path) {
  let level = schemas.flatMap(expand);
  for (const part of path.split('.')) {
    const declaring = level.filter(schema => isPlainObject(schema.properties));
    if (declaring.length === 0) {
      return true;
    }
    const next = declaring.filter(schema => Object.hasOwn(schema.properties, part))
      .map(schema => schema.properties[part]);
    if (next.length === 0) {
      return false;
    }
    level = next.flatMap(expand);
  }
  return true;
}

/**
 * Checks the search section against the types of the set: every named type exists with its kind, and
 * every field path is defined by it. Expects a section without problems of shape.
 * @param {Object} section - the manifest entry `search`
 * @param {import('../types/type-registry.js').TypeRegistry} types
 * @returns {Array<string>} problems
 */
export function checkSearchTypes(section, types) {
  const prefix = 'manifest entry "search"';
  const problems = [];
  if (section.results !== undefined && !types.has('page', section.results)) {
    problems.push(`${prefix}: the results type ${section.results} is not a page type of the set`);
  }
  for (const [group, kind] of Object.entries(KIND_OF_GROUP)) {
    for (const [name, declaration] of Object.entries(section[group] || {})) {
      const type = types.get(kind, name);
      if (!type) {
        problems.push(`${prefix}: ${kind} type ${name} is not in the set`);
        continue;
      }
      const paths = [
        ...Object.keys(declaration.fields),
        ...(declaration.returned || []),
        ...(declaration.files || [])
      ];
      for (const path of new Set(paths)) {
        if (!definesField(type.schemas, path)) {
          problems.push(`${prefix}: ${kind} type ${name} defines no field ${path}`);
        }
      }
    }
  }
  return problems;
}
