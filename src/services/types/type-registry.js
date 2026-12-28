/**
 * Type registry: holds the type definitions of pages and items and validates content against them.
 *
 * A definition is a JSON document:
 *   name      string, required; unique per kind
 *   kind      "page" | "item", required
 *   base      string, optional; name of a definition of the same kind this one is derived from
 *   schema    JSON Schema for the content's `data`, optional (default: any object)
 *   slots     object, optional; one key per slot name, the value holds options of the slot
 *             { key, as, entryKey }: how the rendered children reach the template, as one string
 *             of markup under `key` (as "markup", the default) or as a list under `key` with one
 *             entry per child holding its markup under `entryKey` (as "list"); key defaults to the
 *             slot name, entryKey to "markup"
 *             A list slot may also state entryBase (a path data or data.x: each entry starts from a
 *             copy of that object of the child) and entryData (entry keys, dotted for nested
 *             positions, with paths id, type or data.x to values of the child)
 *   selections object, optional; one key per selection property of the data, the value binds
 *             it for templates: { key, as: "list" | "one", entryBase, entryData } with paths id,
 *             type, path, data.x or metadata.x of the picked entry
 *   delivery  "template" | "data", optional (default: "template"; pages always "template")
 *   template  string, optional; the handle of the template that renders content of this type
 *
 * A derived type inherits slots, selection bindings, delivery and template from its base unless it
 * states its own.
 * Its content must be valid against the base schema and its own schema.
 */
import fs from 'fs';
import path from 'path';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import { SELECTION_SCHEMA, selectionProperties } from '../content/selections.js';
import { isSafePath } from '../templates/value-paths.js';
import { listSetFiles, readSetFile } from '../templates/set-files.js';

export const KINDS = ['page', 'item'];
export const DELIVERY_MODES = ['template', 'data'];
const NAME_PATTERN = /^[a-z0-9][a-z0-9-]*$/;
const DEFAULT_SCHEMA = { type: 'object' };

/**
 * Raised when a set of definitions cannot be loaded. Lists every problem found.
 */
export class TypeDefinitionError extends Error {
  constructor(problems) {
    super(`Invalid type definitions: ${problems.map(p => `${p.definition}: ${p.message}`).join('; ')}`);
    this.name = 'TypeDefinitionError';
    this.problems = problems;
  }
}

const key = (kind, name) => `${kind}:${name}`;

/**
 * Turns ajv errors into violations with a location in the data and a message.
 */
export function toViolations(errors = []) {
  return errors.map(error => {
    let location = error.instancePath || '';
    if (error.keyword === 'required' && error.params && error.params.missingProperty) {
      location = `${location}/${error.params.missingProperty}`;
    }
    if (error.keyword === 'additionalProperties' && error.params && error.params.additionalProperty) {
      location = `${location}/${error.params.additionalProperty}`;
    }
    return { location: location || '/', message: error.message };
  });
}

/** How the rendered children of a slot reach the template of their holder. */
const SLOT_BINDINGS = ['markup', 'list'];

/**
 * Checks the binding of a slot: { key, as: "markup" | "list", entryKey } (all optional).
 */
function checkSlotBinding(name, options) {
  const messages = [];
  if (options.key !== undefined && (typeof options.key !== 'string' || !options.key)) {
    messages.push(`slot ${name}: key must be a non-empty string`);
  }
  if (options.as !== undefined && !SLOT_BINDINGS.includes(options.as)) {
    messages.push(`slot ${name}: as must be one of: ${SLOT_BINDINGS.join(', ')}`);
  }
  if (options.entryKey !== undefined) {
    if (typeof options.entryKey !== 'string' || !options.entryKey) {
      messages.push(`slot ${name}: entryKey must be a non-empty string`);
    } else if (options.as !== 'list') {
      messages.push(`slot ${name}: entryKey applies only to a slot bound as list`);
    }
  }
  if (options.entryBase !== undefined) {
    if (options.as !== 'list') {
      messages.push(`slot ${name}: entryBase applies only to a slot bound as list`);
    } else if (typeof options.entryBase !== 'string' || !SLOT_BASE_PATH.test(options.entryBase)) {
      messages.push(`slot ${name}: entryBase must be data or data followed by property names`);
    }
  }
  if (options.entryData !== undefined) {
    messages.push(...checkEntryData(name, options));
  }
  return messages;
}

/** A path to the object of a child that the entries of a list slot start from. */
const SLOT_BASE_PATH = /^data(\.[^.]+)*$/;

/** A path to a value of a child for a list entry: id, type, or data followed by property names. */
const ENTRY_DATA_PATH = /^(id|type|data(\.[^.]+)*)$/;

function checkEntryData(name, options) {
  const { entryData } = options;
  if (options.as !== 'list') {
    return [`slot ${name}: entryData applies only to a slot bound as list`];
  }
  if (!entryData || typeof entryData !== 'object' || Array.isArray(entryData)) {
    return [`slot ${name}: entryData must be an object of entry keys and paths`];
  }
  const entryKey = options.entryKey || 'markup';
  const messages = [];
  for (const [key, path] of Object.entries(entryData)) {
    if (!key) {
      messages.push(`slot ${name}: entryData keys must be non-empty`);
    } else if (!isSafePath(key)) {
      messages.push(`slot ${name}: entryData key ${key} must be property names separated by dots`);
    } else if (key === entryKey) {
      messages.push(`slot ${name}: entryData key ${key} is the entry key`);
    } else if (typeof path !== 'string' || !ENTRY_DATA_PATH.test(path)) {
      messages.push(`slot ${name}: entryData ${key}: path must be id, type, or data followed by property names`);
    }
  }
  return messages;
}

/** Forms in which a template receives what a selection picked. */
const SELECTION_FORMS = ['list', 'one'];

/** A path to a value of a picked entry: id, type, path, or data or metadata followed by property names. */
const SELECTION_ENTRY_PATH = /^(id|type|path|(data|metadata)(\.[^.]+)*)$/;

/**
 * Checks the binding of a selection property on its own:
 * { key, as: "list" | "one", entryBase, entryData } (all optional).
 */
export function checkSelectionBinding(name, options) {
  const messages = [];
  if (options.key !== undefined && (typeof options.key !== 'string' || !options.key)) {
    messages.push(`selection ${name}: key must be a non-empty string`);
  }
  if (options.as !== undefined && !SELECTION_FORMS.includes(options.as)) {
    messages.push(`selection ${name}: as must be one of: ${SELECTION_FORMS.join(', ')}`);
  }
  if (options.entryBase !== undefined && (typeof options.entryBase !== 'string' || !SELECTION_ENTRY_PATH.test(options.entryBase))) {
    messages.push(`selection ${name}: entryBase must be id, type, path, or data or metadata followed by property names`);
  }
  if (options.entryData !== undefined) {
    const { entryData } = options;
    if (!entryData || typeof entryData !== 'object' || Array.isArray(entryData)) {
      messages.push(`selection ${name}: entryData must be an object of entry keys and paths`);
    } else {
      for (const [entryKey, entryPath] of Object.entries(entryData)) {
        if (!isSafePath(entryKey)) {
          messages.push(`selection ${name}: entryData key "${entryKey}" must be property names separated by dots`);
        } else if (typeof entryPath !== 'string' || !SELECTION_ENTRY_PATH.test(entryPath)) {
          messages.push(`selection ${name}: entryData ${entryKey}: path must be id, type, path, or data or metadata followed by property names`);
        }
      }
    }
  }
  return messages;
}

export class TypeRegistry {
  /**
   * @param {Array<Object>} definitions - raw definitions
   * @param {Object} [options]
   * @param {Function} [options.sourceOf] - returns a label for a definition, used in error messages
   */
  constructor(definitions = [], options = {}) {
    this.ajv = new Ajv({ allErrors: true });
    addFormats(this.ajv);
    // Definitions declare a selection with { "$ref": "selection" }
    this.ajv.addSchema(SELECTION_SCHEMA);
    this.types = new Map();
    this.load(definitions, options.sourceOf || (definition => definition && definition.name ? definition.name : '(unnamed)'));
  }

  /**
   * Loads every `.json`, `.yaml` and `.yml` file of a directory as one definition. A name in more
   * than one format is a problem.
   * @param {string} directory
   * @returns {TypeRegistry}
   */
  static fromDirectory(directory) {
    if (!fs.existsSync(directory)) {
      throw new TypeDefinitionError([{ definition: directory, message: 'directory does not exist' }]);
    }
    const listed = listSetFiles(directory);
    const files = listed.files;
    const problems = listed.problems.map(message => ({ definition: path.basename(directory), message }));
    const definitions = [];
    const sources = new Map();
    for (const file of files) {
      try {
        const definition = readSetFile(path.join(directory, file));
        definitions.push(definition);
        sources.set(definition, file);
      } catch (error) {
        problems.push({ definition: file, message: `cannot be read: ${error.reason ?? error.message}` });
      }
    }
    if (problems.length) {
      throw new TypeDefinitionError(problems);
    }
    return new TypeRegistry(definitions, {
      sourceOf: definition => {
        const file = sources.get(definition);
        const name = definition && definition.name ? definition.name : '(unnamed)';
        return file ? `${name} (${file})` : name;
      }
    });
  }

  load(definitions, sourceOf) {
    const problems = [];
    const raw = new Map();

    // Check each definition on its own and collect them by kind and name
    for (const definition of definitions) {
      const label = sourceOf(definition);
      const own = this.checkDefinition(definition);
      if (own.length) {
        own.forEach(message => problems.push({ definition: label, message }));
        continue;
      }
      const id = key(definition.kind, definition.name);
      if (raw.has(id)) {
        problems.push({ definition: label, message: `duplicate ${definition.kind} type name "${definition.name}"` });
        continue;
      }
      raw.set(id, { definition, label });
    }

    // Check bases: they must exist, be of the same kind and not lead to a cycle
    for (const { definition, label } of raw.values()) {
      if (!definition.base) {
        continue;
      }
      const baseOfOtherKind = KINDS.filter(kind => kind !== definition.kind)
        .some(kind => raw.has(key(kind, definition.base)));
      if (!raw.has(key(definition.kind, definition.base))) {
        problems.push({
          definition: label,
          message: baseOfOtherKind
            ? `base "${definition.base}" is not of kind ${definition.kind}`
            : `base "${definition.base}" does not exist`
        });
        continue;
      }
      const seen = new Set([definition.name]);
      let current = raw.get(key(definition.kind, definition.base));
      while (current) {
        if (seen.has(current.definition.name)) {
          problems.push({ definition: label, message: 'base types form a cycle' });
          break;
        }
        seen.add(current.definition.name);
        current = current.definition.base ? raw.get(key(definition.kind, current.definition.base)) : null;
      }
    }

    if (problems.length) {
      throw new TypeDefinitionError(problems);
    }

    // Resolve inheritance and compile one validator per type
    const resolve = (id) => {
      if (this.types.has(id)) {
        return this.types.get(id);
      }
      const { definition, label } = raw.get(id);
      const base = definition.base ? resolve(key(definition.kind, definition.base)) : null;
      const ownSchema = definition.schema || DEFAULT_SCHEMA;
      const schemas = base ? [...base.schemas, ownSchema] : [ownSchema];
      let validate;
      try {
        validate = this.ajv.compile(schemas.length === 1 ? schemas[0] : { allOf: schemas });
      } catch (error) {
        throw new TypeDefinitionError([{ definition: label, message: `invalid schema: ${error.message}` }]);
      }
      const selections = selectionProperties(schemas);
      const unknown = Object.keys(definition.selections || {}).filter(name => !selections.includes(name));
      if (unknown.length) {
        throw new TypeDefinitionError(unknown.map(name => ({
          definition: label,
          message: `selection ${name}: the schema does not declare ${name} as a selection`
        })));
      }
      const resolved = {
        name: definition.name,
        kind: definition.kind,
        base: definition.base || null,
        schema: ownSchema,
        schemas,
        slots: definition.slots !== undefined ? definition.slots : (base ? base.slots : {}),
        delivery: definition.delivery || (base ? base.delivery : 'template'),
        template: definition.template !== undefined ? definition.template : (base ? base.template : null),
        ancestors: base ? [base.name, ...base.ancestors] : [],
        selections,
        selectionBindings: definition.selections !== undefined ? definition.selections : (base ? base.selectionBindings : {}),
        validate
      };
      this.types.set(id, resolved);
      return resolved;
    };

    const compileProblems = [];
    for (const id of raw.keys()) {
      try {
        resolve(id);
      } catch (error) {
        if (error instanceof TypeDefinitionError) {
          compileProblems.push(...error.problems);
        } else {
          throw error;
        }
      }
    }
    if (compileProblems.length) {
      this.types.clear();
      throw new TypeDefinitionError(compileProblems);
    }
  }

  /**
   * Checks the shape of a single definition. Returns a list of messages.
   */
  checkDefinition(definition) {
    if (!definition || typeof definition !== 'object' || Array.isArray(definition)) {
      return ['must be a JSON object'];
    }
    const messages = [];
    if (typeof definition.name !== 'string' || !definition.name) {
      messages.push('name is required');
    } else if (!NAME_PATTERN.test(definition.name)) {
      messages.push('name must consist of lower case letters, digits and hyphens');
    }
    if (!KINDS.includes(definition.kind)) {
      messages.push(`kind must be one of: ${KINDS.join(', ')}`);
    }
    if (definition.base !== undefined && (typeof definition.base !== 'string' || !definition.base)) {
      messages.push('base must be a type name');
    }
    if (definition.schema !== undefined) {
      if (!definition.schema || typeof definition.schema !== 'object' || Array.isArray(definition.schema)) {
        messages.push('schema must be a JSON Schema object');
      } else if (!this.ajv.validateSchema(definition.schema)) {
        messages.push(`invalid schema: ${this.ajv.errorsText(this.ajv.errors)}`);
      }
    }
    if (definition.slots !== undefined) {
      const slots = definition.slots;
      if (!slots || typeof slots !== 'object' || Array.isArray(slots)
        || Object.values(slots).some(options => !options || typeof options !== 'object' || Array.isArray(options))) {
        messages.push('slots must be an object with one object per slot name');
      } else {
        for (const [name, options] of Object.entries(slots)) {
          messages.push(...checkSlotBinding(name, options));
        }
      }
    }
    if (definition.selections !== undefined) {
      const bindings = definition.selections;
      if (!bindings || typeof bindings !== 'object' || Array.isArray(bindings)
        || Object.values(bindings).some(options => !options || typeof options !== 'object' || Array.isArray(options))) {
        messages.push('selections must be an object with one object per selection property');
      } else {
        for (const [name, options] of Object.entries(bindings)) {
          messages.push(...checkSelectionBinding(name, options));
        }
      }
    }
    if (definition.delivery !== undefined && !DELIVERY_MODES.includes(definition.delivery)) {
      messages.push(`delivery must be one of: ${DELIVERY_MODES.join(', ')}`);
    }
    if (definition.kind === 'page' && definition.delivery !== undefined && definition.delivery !== 'template') {
      messages.push('page types are delivered by template');
    }
    if (definition.template !== undefined && typeof definition.template !== 'string') {
      messages.push('template must be a string');
    }
    return messages;
  }

  has(kind, name) {
    return this.types.has(key(kind, name));
  }

  /**
   * Returns the resolved definition, or null.
   */
  get(kind, name) {
    return this.types.get(key(kind, name)) || null;
  }

  /**
   * Whether a type is the given type or derived from it.
   */
  isA(kind, name, ancestor) {
    const type = this.get(kind, name);
    return !!type && (type.name === ancestor || type.ancestors.includes(ancestor));
  }

  /**
   * Summary of a definition, as listed by the API.
   */
  static summary(type) {
    return {
      name: type.name,
      kind: type.kind,
      base: type.base,
      slots: type.slots,
      delivery: type.delivery,
      template: type.template
    };
  }

  /**
   * Full definition including the type's own schema, as read by the API.
   */
  static describe(type) {
    return { ...TypeRegistry.summary(type), schema: type.schema };
  }

  list(kind) {
    return Array.from(this.types.values())
      .filter(type => !kind || type.kind === kind)
      .sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name))
      .map(type => TypeRegistry.summary(type));
  }

  /**
   * Validates the data of content of a type.
   * @returns {{valid: boolean, violations: Array<{location: string, message: string}>}}
   */
  validate(kind, name, data) {
    const type = this.get(kind, name);
    if (!type) {
      return { valid: false, violations: [{ location: '/type', message: `undefined ${kind} type "${name}"` }] };
    }
    const valid = type.validate(data === undefined ? {} : data);
    return { valid, violations: valid ? [] : toViolations(type.validate.errors) };
  }
}

export default TypeRegistry;
