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
    for (const [handle, source] of templates) {
      this.hbs.registerPartial(handle, source);
    }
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
   * @returns {string}
   */
  render(handle, context = {}) {
    if (!this.entries.has(handle)) {
      this.entries.set(handle, this.hbs.compile(`{{> ${JSON.stringify(handle)} }}`));
    }
    return this.entries.get(handle)(context);
  }
}
