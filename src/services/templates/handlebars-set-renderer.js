/**
 * Renders templates of a Handlebars template set.
 *
 * Every template of the set is a partial under its handle (`@text`), in a Handlebars instance of
 * its own. Templates extend layouts with `extend`, `block` and `content` (handlebars-layouts).
 * Helpers come from the server only.
 */
import Handlebars from 'handlebars';
import layouts from 'handlebars-layouts';
import { HANDLEBARS_HELPERS } from './handlebars-helpers.js';
import { handleOfReference } from './template-set.js';

/** References with a variant suffix, such as `@text--wide`, in template sources. */
const VARIANT_REFERENCE = /@[A-Za-z0-9_.-]+?--[A-Za-z0-9_-]+/g;

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isEmpty(value) {
  return value === undefined || value === null || (isPlainObject(value) && Object.keys(value).length === 0);
}

export class HandlebarsSetRenderer {
  /**
   * @param {Map<string, string>} templates - template source by handle
   */
  constructor(templates) {
    this.hbs = Handlebars.create();
    layouts.register(this.hbs);
    this.hbs.registerHelper(HANDLEBARS_HELPERS);
    this.templates = templates;
    this.entries = new Map();
    this.compiled = new Map();
    for (const [handle, source] of templates) {
      this.hbs.registerPartial(handle, source);
    }
    // A reference with a variant suffix uses the template without it
    for (const source of templates.values()) {
      for (const reference of source.match(VARIANT_REFERENCE) || []) {
        const handle = handleOfReference(reference);
        if (templates.has(handle) && !templates.has(reference)) {
          this.hbs.registerPartial(reference, templates.get(handle));
        }
      }
    }
    const renderer = this;
    this.hbs.registerHelper('render', function (reference, ...args) {
      return renderer.renderHelper(reference, args);
    });
  }

  /**
   * The compiled template of a reference.
   * @throws {Error} naming the handle if the set has no such template
   */
  template(reference) {
    const handle = handleOfReference(reference);
    if (!this.templates.has(handle)) {
      throw new Error(`The template ${handle} does not exist in the template set`);
    }
    if (!this.compiled.has(handle)) {
      this.compiled.set(handle, this.hbs.compile(this.templates.get(handle)));
    }
    return this.compiled.get(handle);
  }

  /**
   * `{{render "@handle" context merge=true}}`: renders a template by handle. Without a context, or
   * with an empty one, the template gets the value stored under the handle in the data of the page
   * being rendered (@root), or an empty context. With `merge`, the passed context is laid over
   * that value. Fixture data of a pattern library is never used.
   */
  renderHelper(reference, args) {
    const options = args.pop();
    const passed = args[0];
    const handle = handleOfReference(reference);
    const root = options.data && isPlainObject(options.data.root) ? options.data.root : {};
    const storedValue = isPlainObject(root[reference]) ? root[reference] : root[handle];
    const stored = isPlainObject(storedValue) ? storedValue : {};
    let context;
    if (isEmpty(passed)) {
      context = stored;
    } else if (options.hash && options.hash.merge && isPlainObject(passed)) {
      context = { ...stored, ...passed };
    } else {
      context = passed;
    }
    return new this.hbs.SafeString(this.template(handle)(context, { data: options.data }));
  }

  /**
   * Builds a renderer from a prepared set (see prepareTemplateSet).
   * @param {{ handles: Map<string, {file: string}>, sources: Map<string, string> }} prepared
   */
  static fromPrepared(prepared) {
    const templates = new Map();
    for (const [handle, template] of prepared.handles) {
      templates.set(handle, prepared.sources.get(template.file));
    }
    return new HandlebarsSetRenderer(templates);
  }

  /**
   * Renders the template with a handle.
   * @param {string} handle
   * @param {Object} context
   * @param {Object} [options]
   * @param {Object} [options.root] - the data of the page being rendered, as @root
   * @returns {string}
   */
  render(handle, context = {}, { root } = {}) {
    if (!this.entries.has(handle)) {
      this.entries.set(handle, this.hbs.compile(`{{> ${JSON.stringify(handle)} }}`));
    }
    return this.entries.get(handle)(context, root === undefined ? {} : { data: { root } });
  }
}
