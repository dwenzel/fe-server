/**
 * Views: named, read-only JSON answers that a template set declares in its manifest, served at
 * /views/<name>. A view picks published content with a selection, lets a browser application set
 * parts of it with the application's own query parameters, shapes each entry as selection bindings
 * do, and wraps the entries in the answer the application expects:
 *
 *   views:
 *     media:
 *       selection: { pick: pages, type: [article, press], order: [{ property: sortDate, direction: desc }], limit: 1000 }
 *       parameters:
 *         selection: { to: type, list: true, values: { "301": article, "304": press } }
 *         archive: { to: filter, property: archived, values: { "1": true } }
 *         siteId: { ignore: true }
 *       entries: { entryBase: data.mediaEntry, entryData: { link.href: path } }
 *       answer: { entries: data, total: numFound, shared: { settings: mediaLibrary.settings } }
 *
 * A view without a selection answers with fixed values and parts of shared documents only.
 */
import { canonicalLocale } from '../content/locales.js';
import { MAX_LIFETIME } from '../../config/client-cache.js';
import { checkSelection, SELECTION_SCHEMA_ID } from '../content/selections.js';
import { checkSelectionBinding, toViolations } from '../types/type-registry.js';
import { shapedEntry } from '../templates/tree-renderer.js';
import { isSafePath, valueAt } from '../templates/value-paths.js';

/** Names of views, as of endpoints. */
export const VIEW_NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Parts of the selection a parameter can set; `path` only fills placeholders of shared parts. */
const TARGETS = ['type', 'filter', 'limit', 'offset', 'locale', 'path'];

const VIEW_KEYS = ['selection', 'locale', 'parameters', 'entries', 'answer', 'cache'];
const PARAMETER_KEYS = ['to', 'property', 'list', 'values', 'absent', 'ignore'];
const SHARED_KEYS = ['path', 'fallback'];
const CONDITION_KEYS = ['equals', 'in', 'from', 'to'];
const ENTRY_KEYS = ['entryBase', 'entryData'];
const ANSWER_KEYS = ['entries', 'total', 'values', 'shared'];

/** The key of the entries in an answer when the view names none. */
export const DEFAULT_ENTRIES_KEY = 'entries';

const KIND_OF_PICK = { items: 'item', pages: 'page' };

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = value => typeof value === 'string' && value.trim() !== '';
const isScalar = value => ['string', 'number', 'boolean'].includes(typeof value);
const isAnswerKey = value => isText(value) && !value.includes('.');
/** A condition in the form of a selection filter without its property. */
const isCondition = value => isObject(value) && Object.keys(value).length > 0 && Object.keys(value).every(key => CONDITION_KEYS.includes(key));
/** A value a filter parameter can map to: a plain value (equals) or a condition. */
const isFilterValue = value => isScalar(value) || isCondition(value);

/** A placeholder in a shared path: a whole property name in braces. */
const PLACEHOLDER = /^\{([^{}]+)\}$/;
/** A value a placeholder may take: a plain name. */
const PLACEHOLDER_VALUE = /^[A-Za-z0-9_-]+$/;

/** The parameter names of the placeholders in a shared path. */
function placeholdersOf(path) {
  return path.split('.').map(segment => PLACEHOLDER.exec(segment)).filter(Boolean).map(match => match[1]);
}

/** A shared part as { path, fallback }, whether given as a path or as an object. */
function sharedPartOf(location) {
  return typeof location === 'string' ? { path: location } : location;
}

/** The condition a filter parameter adds for a value: a plain value compares for equality. */
function conditionOf(property, value) {
  return isCondition(value) ? { property, ...value } : { property, equals: value };
}

function unknownKeys(object, known, prefix) {
  return Object.keys(object).filter(key => !known.includes(key))
    .map(key => `${prefix} has the unknown key "${key}"; known are ${known.join(', ')}`);
}

/** The part of the selection a parameter sets, for finding two parameters that set the same one. */
function partOf(spec) {
  return spec.to === 'filter' ? `filter on ${spec.property}` : spec.to;
}

function checkParameter(prefix, spec, hasSelection) {
  if (!isObject(spec)) {
    return [`${prefix} must be an object`];
  }
  const problems = unknownKeys(spec, PARAMETER_KEYS, prefix);
  if (spec.ignore !== undefined) {
    if (spec.ignore !== true) {
      problems.push(`${prefix}: ignore must be true`);
    } else if (Object.keys(spec).length > 1) {
      problems.push(`${prefix}: an ignored parameter has no other options`);
    }
    return problems;
  }
  if (!TARGETS.includes(spec.to)) {
    problems.push(`${prefix}: to must be one of: ${TARGETS.join(', ')}`);
    return problems;
  }
  if (spec.to === 'path') {
    for (const option of ['property', 'list', 'values', 'absent']) {
      if (spec[option] !== undefined) {
        problems.push(`${prefix}: a parameter that fills placeholders has no ${option}`);
      }
    }
    return problems;
  }
  if (!hasSelection && spec.to !== 'locale') {
    problems.push(`${prefix}: sets the ${spec.to}, but the view has no selection`);
  }
  if (spec.to === 'filter') {
    if (!isText(spec.property) || !isSafePath(spec.property)) {
      problems.push(`${prefix}: a filter needs property, property names separated by dots`);
    }
  } else if (spec.property !== undefined) {
    problems.push(`${prefix}: property applies only to a filter`);
  }
  if (spec.list !== undefined && typeof spec.list !== 'boolean') {
    problems.push(`${prefix}: list must be true or false`);
  }
  if (spec.list === true && !['type', 'filter'].includes(spec.to)) {
    problems.push(`${prefix}: list applies only to the type and a filter`);
  }
  if (spec.values !== undefined) {
    if (!isObject(spec.values) || !Object.keys(spec.values).length) {
      problems.push(`${prefix}: values must map the application's values to values of the server`);
    } else if (['limit', 'offset'].includes(spec.to)) {
      problems.push(`${prefix}: values do not apply to the ${spec.to}`);
    } else {
      for (const [from, to] of Object.entries(spec.values)) {
        const fits = spec.to === 'filter' ? isFilterValue(to) : isText(to);
        if (!fits) {
          problems.push(`${prefix}: the value "${from}" must map to ${spec.to === 'filter' ? 'text, a number, a boolean or a condition with equals, in, from or to' : `a ${spec.to === 'type' ? 'type name' : 'locale'}`}`);
        } else if (spec.list === true && isCondition(to)) {
          problems.push(`${prefix}: the value "${from}" maps to a condition, which a list cannot combine`);
        } else if (spec.to === 'locale' && canonicalLocale(to) === null) {
          problems.push(`${prefix}: the value "${from}" maps to "${to}", which is not a locale`);
        }
      }
    }
  }
  if (spec.absent !== undefined) {
    if (spec.to !== 'filter') {
      problems.push(`${prefix}: absent applies only to a filter`);
    } else if (!isFilterValue(spec.absent)) {
      problems.push(`${prefix}: absent must be text, a number, a boolean or a condition with equals, in, from or to`);
    }
  }
  return problems;
}

/** Checks one shared part of an answer: a path, or { path, fallback } with placeholders in path. */
function checkSharedPart(prefix, key, location, shared, parameters) {
  const problems = [];
  const part = sharedPartOf(location);
  if (!isObject(part)) {
    return [`${prefix}: shared ${key} must be a shared document, optionally followed by property names, or { path, fallback }`];
  }
  problems.push(...unknownKeys(part, SHARED_KEYS, `${prefix}: shared ${key}`));
  const readsDocument = (option, path, placeholders) => {
    if (typeof path !== 'string' || !isSafePath(path.split('.').map(segment => (placeholders && PLACEHOLDER.test(segment) ? 'x' : segment)).join('.'))) {
      problems.push(`${prefix}: shared ${key}${option} must be a shared document, optionally followed by property names${placeholders ? ' or placeholders {<parameter>}' : ''}`);
      return;
    }
    const document = path.split('.')[0];
    if (PLACEHOLDER.test(document)) {
      problems.push(`${prefix}: shared ${key}${option} must name its shared document without a placeholder`);
    } else if (!shared.includes(document)) {
      problems.push(`${prefix}: shared ${key} reads "${document}", which is not shared data of the set`);
    }
  };
  const objectForm = typeof location !== 'string';
  readsDocument(objectForm ? ' path' : '', part.path, objectForm);
  if (objectForm && typeof part.path === 'string') {
    for (const name of placeholdersOf(part.path)) {
      const spec = parameters[name];
      if (spec === undefined) {
        problems.push(`${prefix}: shared ${key} has the placeholder {${name}}, but the view declares no parameter ${name}`);
      } else if (isObject(spec) && spec.ignore === true) {
        problems.push(`${prefix}: shared ${key} has the placeholder {${name}}, but the parameter ${name} is ignored`);
      }
    }
  }
  if (part.fallback !== undefined) {
    if (typeof part.fallback === 'string' && part.fallback.includes('{')) {
      problems.push(`${prefix}: shared ${key} fallback must not have placeholders`);
    } else {
      readsDocument(' fallback', part.fallback, false);
    }
  }
  return problems;
}

function checkAnswer(prefix, answer, shared, hasSelection, parameters) {
  if (!isObject(answer)) {
    return [`${prefix} must be an object`];
  }
  const problems = unknownKeys(answer, ANSWER_KEYS, prefix);
  const keys = [];
  for (const option of ['entries', 'total']) {
    if (answer[option] === undefined) {
      continue;
    }
    if (!isAnswerKey(answer[option])) {
      problems.push(`${prefix}: ${option} must name a key, without dots`);
    } else if (!hasSelection) {
      problems.push(`${prefix}: ${option} needs a selection`);
    } else {
      keys.push(answer[option]);
    }
  }
  if (hasSelection && answer.entries === undefined) {
    keys.push(DEFAULT_ENTRIES_KEY);
  }
  if (answer.values !== undefined) {
    if (!isObject(answer.values)) {
      problems.push(`${prefix}: values must be an object`);
    } else {
      keys.push(...Object.keys(answer.values));
    }
  }
  if (answer.shared !== undefined) {
    if (!isObject(answer.shared)) {
      problems.push(`${prefix}: shared must map answer keys to <document>.<path>`);
    } else {
      for (const [key, location] of Object.entries(answer.shared)) {
        keys.push(key);
        problems.push(...checkSharedPart(prefix, key, location, shared, parameters));
      }
    }
  }
  for (const key of new Set(keys.filter((key, index) => keys.indexOf(key) !== index))) {
    problems.push(`${prefix}: the key "${key}" is given more than once`);
  }
  for (const key of keys.filter(key => !isAnswerKey(key))) {
    problems.push(`${prefix}: the key "${key}" must be non-empty and without dots`);
  }
  return problems;
}

function checkView(name, view, { maxItems, shared }) {
  const prefix = `view ${name}`;
  if (!isObject(view)) {
    return [`${prefix} must be an object`];
  }
  const problems = unknownKeys(view, VIEW_KEYS, prefix);
  const hasSelection = view.selection !== undefined;
  if (hasSelection) {
    if (!isObject(view.selection)) {
      problems.push(`${prefix}: selection must be an object`);
    } else if (view.selection.limit !== undefined && Number.isInteger(view.selection.limit) && view.selection.limit > maxItems) {
      problems.push(`${prefix}: limit ${view.selection.limit} is above the maximum of ${maxItems} entries (VIEW_MAX_ITEMS)`);
    }
  }
  if (view.locale !== undefined && canonicalLocale(view.locale) === null) {
    problems.push(`${prefix}: locale must be a language with an optional script and region, such as de-DE`);
  }
  if (view.parameters !== undefined) {
    if (!isObject(view.parameters)) {
      problems.push(`${prefix}: parameters must be an object`);
    } else {
      const parts = new Map();
      for (const [parameter, spec] of Object.entries(view.parameters)) {
        const found = checkParameter(`${prefix}: parameter ${parameter}`, spec, hasSelection);
        problems.push(...found);
        if (!found.length && spec.ignore !== true && spec.to !== 'path') {
          const part = partOf(spec);
          if (parts.has(part)) {
            problems.push(`${prefix}: the parameters ${parts.get(part)} and ${parameter} both set the ${part}`);
          } else {
            parts.set(part, parameter);
          }
        }
      }
    }
  }
  if (view.entries !== undefined) {
    if (!isObject(view.entries)) {
      problems.push(`${prefix}: entries must be an object`);
    } else if (!hasSelection) {
      problems.push(`${prefix}: entries needs a selection`);
    } else {
      problems.push(...unknownKeys(view.entries, ENTRY_KEYS, `${prefix}: entries`));
      problems.push(...checkSelectionBinding('entries', view.entries).map(message => `${prefix}: ${message.replace(/^selection entries: /, 'entries: ')}`));
    }
  }
  if (view.answer !== undefined) {
    problems.push(...checkAnswer(`${prefix}: answer`, view.answer, shared, hasSelection, isObject(view.parameters) ? view.parameters : {}));
  }
  if (view.cache !== undefined) {
    if (!isObject(view.cache)) {
      problems.push(`${prefix}: cache must be an object with maxAge`);
    } else {
      problems.push(...unknownKeys(view.cache, ['maxAge'], `${prefix}: cache`));
      const { maxAge } = view.cache;
      if (!Number.isInteger(maxAge) || maxAge < 0 || maxAge > MAX_LIFETIME) {
        problems.push(`${prefix}: cache.maxAge must be a whole number of seconds from 0 to ${MAX_LIFETIME}`);
      }
    }
  }
  return problems;
}

/**
 * Checks the manifest entry `views` on its own: names, options, parameter bindings, answer keys
 * and the shared documents they read. Selections and type names are checked with the types of
 * the set (checkViewTypes).
 * @param {*} views
 * @param {{ maxItems: number, shared?: Array<string> }} options
 * @returns {Array<string>} problems, each naming the view and the option
 */
export function checkViews(views, { maxItems, shared = [] }) {
  if (!isObject(views)) {
    return ['manifest entry "views" must be an object of view names and their declarations'];
  }
  const problems = [];
  for (const [name, view] of Object.entries(views)) {
    if (!VIEW_NAME.test(name)) {
      problems.push(`view ${name}: the name must be lower case letters and digits, separated by single hyphens`);
      continue;
    }
    problems.push(...checkView(name, view, { maxItems, shared }));
  }
  return problems;
}

/**
 * Checks the selections of views and the types their parameters map to against the types of a
 * set.
 * @param {Object} views - the manifest entry, already checked with checkViews
 * @param {import('../types/type-registry.js').TypeRegistry} types
 * @returns {Array<string>} problems
 */
export function checkViewTypes(views, types) {
  const problems = [];
  for (const [name, view] of Object.entries(views)) {
    if (!isObject(view.selection)) {
      continue;
    }
    const prefix = `view ${name}`;
    if (!types.ajv.validate(SELECTION_SCHEMA_ID, view.selection)) {
      problems.push(...toViolations(types.ajv.errors).map(v => `${prefix}: selection${v.location} ${v.message}`));
      continue;
    }
    problems.push(...checkSelection(view.selection, types, '').map(v => `${prefix}: selection${v.location} ${v.message}`));
    const kind = KIND_OF_PICK[view.selection.pick];
    for (const [parameter, spec] of Object.entries(isObject(view.parameters) ? view.parameters : {})) {
      if (spec.to === 'filter') {
        const given = [...Object.entries(isObject(spec.values) ? spec.values : {}), ...(spec.absent === undefined ? [] : [['absent', spec.absent]])];
        for (const [from, value] of given.filter(([, value]) => isCondition(value))) {
          const probe = { ...view.selection, filter: [conditionOf(spec.property, value)] };
          const label = from === 'absent' ? 'absent' : `the value "${from}"`;
          if (!types.ajv.validate(SELECTION_SCHEMA_ID, probe)) {
            problems.push(...toViolations(types.ajv.errors).map(v => `${prefix}: parameter ${parameter}: ${label} is not a filter condition: ${v.message}`));
          } else {
            problems.push(...checkSelection(probe, types, '').map(v => `${prefix}: parameter ${parameter}: ${label}: ${v.message}`));
          }
        }
        continue;
      }
      if (spec.to !== 'type' || !isObject(spec.values)) {
        continue;
      }
      for (const [from, typeName] of Object.entries(spec.values)) {
        if (!types.has(kind, typeName)) {
          problems.push(`${prefix}: parameter ${parameter} maps "${from}" to the ${kind} type "${typeName}", which the set does not define`);
        }
      }
    }
  }
  return problems;
}

/**
 * Thrown for a request a view cannot answer: an undeclared parameter, a value outside a value map
 * or a malformed value. Carries the violations, each naming the parameter.
 */
export class ViewRequestError extends Error {
  constructor(violations) {
    super(violations.map(v => `${v.location}: ${v.message}`).join('; '));
    this.name = 'ViewRequestError';
    this.violations = violations;
  }
}

/**
 * Builds the selection and locale of one request from a view and the request's query parameters.
 * The locale is the value of the parameter bound to it, else the view's locale, else the default.
 * @param {Object} view - a checked declaration
 * @param {URLSearchParams} params
 * @param {number} maxItems
 * @param {Object} [options]
 * @param {string|null} [options.defaultLocale] - the first locale of the site, if it has any
 * @param {{ check: Function }} [options.localePolicy] - the locales a parameter may name
 * @returns {{ selection: Object|null, locale: string|null, given: Map<string, string> }} given holds
 *   the raw value of each parameter of the request that is not ignored, for placeholders
 * @throws {ViewRequestError}
 */
export function requestOf(view, params, maxItems, { defaultLocale = null, localePolicy = null } = {}) {
  const declared = isObject(view.parameters) ? view.parameters : {};
  const violations = [];
  const selection = view.selection ? structuredClone(view.selection) : null;
  let locale = view.locale === undefined ? defaultLocale : canonicalLocale(view.locale);
  const given = new Map();
  if (selection && (selection.limit === undefined || selection.limit > maxItems)) {
    selection.limit = maxItems;
  }

  for (const name of new Set(params.keys())) {
    const spec = declared[name];
    if (spec === undefined) {
      violations.push({ location: name, message: `unknown parameter "${name}"` });
      continue;
    }
    if (spec.ignore === true) {
      continue;
    }
    const all = params.getAll(name);
    if (all.length > 1) {
      violations.push({ location: name, message: `${name} may be given once` });
      continue;
    }
    given.set(name, all[0]);
    if (spec.to === 'path') {
      continue;
    }
    const raw = spec.list ? all[0].split(',').map(value => value.trim()).filter(Boolean) : [all[0]];
    if (!raw.length) {
      violations.push({ location: name, message: `${name} must not be empty` });
      continue;
    }
    let values = raw;
    if (spec.values) {
      const outside = raw.filter(value => !Object.hasOwn(spec.values, value));
      if (outside.length) {
        violations.push({ location: name, message: `${name} does not accept ${outside.map(value => `"${value}"`).join(', ')}` });
        continue;
      }
      values = raw.map(value => spec.values[value]);
    }
    switch (spec.to) {
      case 'type':
        selection.type = values.length > 1 ? [...new Set(values)] : values[0];
        break;
      case 'filter':
        selection.filter = [...(selection.filter || []), spec.list ? { property: spec.property, in: values } : conditionOf(spec.property, values[0])];
        break;
      case 'limit':
      case 'offset': {
        if (!/^\d+$/.test(values[0])) {
          violations.push({ location: name, message: `${name} must be a whole number` });
        } else if (spec.to === 'limit' && Number(values[0]) > maxItems) {
          violations.push({ location: name, message: `${name} must be at most ${maxItems}` });
        } else {
          selection[spec.to] = Number(values[0]);
        }
        break;
      }
      case 'locale': {
        const checked = localePolicy ? localePolicy.check(values[0]) : { locale: canonicalLocale(values[0]) };
        if (!checked.locale) {
          violations.push({ location: name, message: checked.message ? `${name}: ${checked.message}` : `${name} must be a language with an optional script and region, such as de-DE` });
        } else {
          locale = checked.locale;
        }
        break;
      }
      default:
        break;
    }
  }
  for (const [name, spec] of Object.entries(declared)) {
    if (spec.to === 'filter' && spec.absent !== undefined && !params.has(name)) {
      selection.filter = [...(selection.filter || []), conditionOf(spec.property, spec.absent)];
    }
  }
  if (violations.length) {
    throw new ViewRequestError(violations);
  }
  return { selection, locale, given };
}

/**
 * The paths to read a shared part from, in order: its path with the placeholders filled, if every
 * placeholder's parameter is given, then its fallback.
 * @param {{ path: string, fallback?: string }} part
 * @param {Map<string, string>} given - the raw values of the request's parameters
 * @returns {Array<string>}
 * @throws {ViewRequestError} for a placeholder value that is not a plain name
 */
function sharedPathsOf(part, given) {
  const paths = [];
  const names = placeholdersOf(part.path);
  const bad = names.filter(name => given.has(name) && !PLACEHOLDER_VALUE.test(given.get(name)));
  if (bad.length) {
    throw new ViewRequestError([...new Set(bad)].map(name => ({ location: name, message: `${name} must be letters, digits, - or _` })));
  }
  if (names.every(name => given.has(name))) {
    paths.push(part.path.split('.').map(segment => {
      const match = PLACEHOLDER.exec(segment);
      return match ? given.get(match[1]) : segment;
    }).join('.'));
  }
  if (part.fallback !== undefined) {
    paths.push(part.fallback);
  }
  return paths;
}

/**
 * The views of the active set, answered from the stored content.
 */
export class Views {
  /**
   * @param {Object} declarations - the manifest entry `views`, checked; none for a set without views
   * @param {Object} services
   * @param {import('../content/selections.js').SelectionResolver} services.resolver
   * @param {import('../types/type-registry.js').TypeRegistry} services.types
   * @param {{ getShared: Function }} services.repository - reads shared documents
   * @param {number} services.maxItems
   * @param {import('../content/locales.js').LocalePolicy} [services.localePolicy] - the locales of the
   *   site; its first one is the locale of a view that names none
   */
  constructor(declarations, { resolver, types, repository, maxItems, localePolicy = null }) {
    this.declarations = isObject(declarations) ? declarations : {};
    this.resolver = resolver;
    this.types = types;
    this.repository = repository;
    this.maxItems = maxItems;
    this.localePolicy = localePolicy;
    this.defaultLocale = localePolicy && localePolicy.allowed.length ? localePolicy.allowed[0] : null;
  }

  has(name) {
    return Object.hasOwn(this.declarations, name);
  }

  /** The lifetime in seconds a view declares for browsers and other caches, if any. */
  lifetimeOf(name) {
    const view = this.has(name) ? this.declarations[name] : null;
    return view && isObject(view.cache) ? view.cache.maxAge : undefined;
  }

  /** A shared document in a locale, else the one without locale. */
  async sharedDocument(name, locale) {
    return (locale ? await this.repository.getShared(name, locale) : null) ?? await this.repository.getShared(name, null);
  }

  /**
   * The answer of a view to a request.
   * @param {string} name - a declared view
   * @param {URLSearchParams} params - the query parameters of the request
   * @returns {Promise<Object>}
   * @throws {ViewRequestError}
   */
  async answer(name, params) {
    const view = this.declarations[name];
    const { selection, locale, given } = requestOf(view, params, this.maxItems, { defaultLocale: this.defaultLocale, localePolicy: this.localePolicy });
    const answer = {};
    const options = isObject(view.answer) ? view.answer : {};
    const sharedParts = Object.entries(isObject(options.shared) ? options.shared : {})
      .map(([key, location]) => [key, sharedPathsOf(sharedPartOf(location), given)]);

    if (selection) {
      const violations = [];
      if (!this.types.ajv.validate(SELECTION_SCHEMA_ID, selection)) {
        violations.push(...toViolations(this.types.ajv.errors));
      } else {
        violations.push(...checkSelection(selection, this.types, ''));
      }
      if (violations.length) {
        throw new ViewRequestError(violations.map(v => ({ location: v.location.replace(/^\//, '') || 'selection', message: v.message })));
      }
      const result = await this.resolver.resolve(selection, locale ? { locale } : undefined);
      const shape = isObject(view.entries) ? view.entries : {};
      const entries = shape.entryBase === undefined && shape.entryData === undefined
        ? result.entries
        : result.entries.map(entry => shapedEntry(entry, shape.entryBase, shape.entryData));
      answer[options.entries || DEFAULT_ENTRIES_KEY] = entries;
      if (options.total !== undefined) {
        answer[options.total] = result.total;
      }
    }
    for (const [key, value] of Object.entries(isObject(options.values) ? options.values : {})) {
      answer[key] = structuredClone(value);
    }
    for (const [key, paths] of sharedParts) {
      for (const path of paths) {
        const value = await this.sharedValue(path, locale);
        if (value !== undefined) {
          answer[key] = value;
          break;
        }
      }
    }
    return answer;
  }

  /** The value at <document>.<path> of a shared document in a locale, undefined if there is none. */
  async sharedValue(location, locale) {
    const [document, ...rest] = location.split('.');
    const content = await this.sharedDocument(document, locale);
    if (content === null || content === undefined) {
      return undefined;
    }
    return rest.length ? valueAt(content, rest.join('.')) : content;
  }
}
