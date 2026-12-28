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
   * @param {Object} [options]
   * @param {import('./set-assets.js').SetAssets} [options.assets] - addresses of the set's static
   *   files for the helper `asset`; without them the helper gives the file as it is named
   */
  constructor(templates, { assets = null } = {}) {
    this.hbs = Handlebars.create();
    layouts.register(this.hbs);
    this.hbs.registerHelper(HANDLEBARS_HELPERS);
    // {{asset "img/logo.svg"}}: the versioned address of a file of the set
    this.hbs.registerHelper('asset', file => (assets ? assets.helperAddressOf(file) : String(file)));
    this.templates = templates;
    this.entries = new Map();
    this.compiled = new Map();
    for (const handle of templates.keys()) {
      this.hbs.registerPartial(handle, this.partial(handle));
    }
    // A reference with a variant suffix uses the template without it
    for (const source of templates.values()) {
      for (const reference of source.match(VARIANT_REFERENCE) || []) {
        const handle = handleOfReference(reference);
        if (templates.has(handle) && !templates.has(reference)) {
          this.hbs.registerPartial(reference, this.partial(handle));
        }
      }
    }
    const renderer = this;
    this.hbs.registerHelper('render', function (reference, ...args) {
      return renderer.renderHelper(reference, args);
    });
  }

  /**
   * A template as partial: it renders with the shared data of the current render (@shared in the
   * data frame) under its own context, so that values passed explicitly take precedence.
   */
  partial(handle) {
    return (context, options = {}) => {
      const shared = options.data && isPlainObject(options.data.shared) ? options.data.shared : null;
      const withShared = shared && isPlainObject(context) ? { ...shared, ...context } : context;
      return this.template(handle)(withShared, options);
    };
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
    this.template(handle);
    return new this.hbs.SafeString(this.partial(handle)(context, { data: options.data }));
  }

  /**
   * Builds a renderer from a prepared set (see prepareTemplateSet).
   * @param {{ handles: Map<string, {file: string}>, sources: Map<string, string> }} prepared
   */
  static fromPrepared(prepared, { assets = null } = {}) {
    const templates = new Map();
    for (const [handle, template] of prepared.handles) {
      templates.set(handle, prepared.sources.get(template.file));
    }
    return new HandlebarsSetRenderer(templates, { assets });
  }

  /**
   * Markup that templates output as it is, also with double braces.
   * @param {string} markup
   */
  safe(markup) {
    return new this.hbs.SafeString(markup);
  }

  /**
   * Renders the template a reference points to.
   * @param {string} reference - a handle, possibly with a variant suffix
   * @throws {Error} naming the handle if the set has no such template
   * @param {Object} context
   * @param {Object} [options]
   * @param {Object} [options.root] - the data of the page being rendered, as @root
   * @param {Object} [options.shared] - shared data by name, available in every template
   * @param {string} [options.locale] - effective locale of the page being rendered, as @locale
   * @returns {string}
   */
  render(reference, context = {}, { root, shared, locale } = {}) {
    const handle = handleOfReference(reference);
    this.template(handle);
    if (!this.entries.has(handle)) {
      this.entries.set(handle, this.hbs.compile(`{{> ${JSON.stringify(handle)} }}`));
    }
    const data = {};
    if (root !== undefined) {
      data.root = root;
    }
    if (shared !== undefined) {
      data.shared = shared;
    }
    if (locale !== undefined) {
      data.locale = locale;
    }
    return this.entries.get(handle)(context, { data });
  }
}
