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
import { checkSelection, SELECTION_SCHEMA_ID } from '../content/selections.js';
import { checkSelectionBinding, toViolations } from '../types/type-registry.js';
import { shapedEntry } from '../templates/tree-renderer.js';
import { isSafePath, valueAt } from '../templates/value-paths.js';

/** Names of views, as of endpoints. */
export const VIEW_NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Parts of the selection a parameter can set. */
const TARGETS = ['type', 'filter', 'limit', 'offset', 'locale'];

const VIEW_KEYS = ['selection', 'locale', 'parameters', 'entries', 'answer'];
const PARAMETER_KEYS = ['to', 'property', 'list', 'values', 'ignore'];
const ENTRY_KEYS = ['entryBase', 'entryData'];
const ANSWER_KEYS = ['entries', 'total', 'values', 'shared'];

/** The key of the entries in an answer when the view names none. */
export const DEFAULT_ENTRIES_KEY = 'entries';

const KIND_OF_PICK = { items: 'item', pages: 'page' };

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = value => typeof value === 'string' && value.trim() !== '';
const isScalar = value => ['string', 'number', 'boolean'].includes(typeof value);
const isAnswerKey = value => isText(value) && !value.includes('.');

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
        const fits = spec.to === 'filter' ? isScalar(to) : isText(to);
        if (!fits) {
          problems.push(`${prefix}: the value "${from}" must map to ${spec.to === 'filter' ? 'text, a number or a boolean' : `a ${spec.to === 'type' ? 'type name' : 'locale'}`}`);
        } else if (spec.to === 'locale' && canonicalLocale(to) === null) {
          problems.push(`${prefix}: the value "${from}" maps to "${to}", which is not a locale`);
        }
      }
    }
  }
  return problems;
}

function checkAnswer(prefix, answer, shared, hasSelection) {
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
        const document = typeof location === 'string' ? location.split('.')[0] : undefined;
        if (typeof location !== 'string' || !isSafePath(location)) {
          problems.push(`${prefix}: shared ${key} must be a shared document, optionally followed by property names`);
        } else if (!shared.includes(document)) {
          problems.push(`${prefix}: shared ${key} reads "${document}", which is not shared data of the set`);
        }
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
        if (!found.length && spec.ignore !== true) {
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
    problems.push(...checkAnswer(`${prefix}: answer`, view.answer, shared, hasSelection));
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
 * @returns {{ selection: Object|null, locale: string|null }}
 * @throws {ViewRequestError}
 */
export function requestOf(view, params, maxItems, { defaultLocale = null, localePolicy = null } = {}) {
  const declared = isObject(view.parameters) ? view.parameters : {};
  const violations = [];
  const selection = view.selection ? structuredClone(view.selection) : null;
  let locale = view.locale === undefined ? defaultLocale : canonicalLocale(view.locale);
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
    const given = params.getAll(name);
    if (given.length > 1) {
      violations.push({ location: name, message: `${name} may be given once` });
      continue;
    }
    const raw = spec.list ? given[0].split(',').map(value => value.trim()).filter(Boolean) : [given[0]];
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
        selection.filter = [...(selection.filter || []), spec.list ? { property: spec.property, in: values } : { property: spec.property, equals: values[0] }];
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
  if (violations.length) {
    throw new ViewRequestError(violations);
  }
  return { selection, locale };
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
    const { selection, locale } = requestOf(view, params, this.maxItems, { defaultLocale: this.defaultLocale, localePolicy: this.localePolicy });
    const answer = {};
    const options = isObject(view.answer) ? view.answer : {};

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
    for (const [key, location] of Object.entries(isObject(options.shared) ? options.shared : {})) {
      const [document, ...rest] = location.split('.');
      const content = await this.sharedDocument(document, locale);
      const value = content === null || content === undefined ? undefined : (rest.length ? valueAt(content, rest.join('.')) : content);
      if (value !== undefined) {
        answer[key] = value;
      }
    }
    return answer;
  }
}
