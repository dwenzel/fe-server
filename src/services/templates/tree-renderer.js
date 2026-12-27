/**
 * Renders a delivered page or item with the templates of a Handlebars template set.
 *
 * The item tree is rendered from the leaves upward. The template of a page or item gets its data;
 * the type definition binds each slot to a key of that data, under which the template finds the
 * rendered children: as one string of markup, or as a list with one entry per child, which can also
 * hold values of the child named by the binding (entryData). Items of a
 * type delivered as data produce no markup. The data of the page is the root data that `render`
 * falls back to.
 *
 * A selection in the data is replaced by the list of what it picked: one entry per item or page
 * with its id, type and data, for a page also its metadata and path. The template of the holder
 * renders the entries. A selection binding of the type (selectionBindings) can hand them over
 * under another key, as the first entry alone, and shaped from a base object and values at paths.
 */
import { setAt, valueAt } from './value-paths.js';

export class TreeRenderer {
  /**
   * @param {import('./handlebars-set-renderer.js').HandlebarsSetRenderer} renderer
   * @param {import('../types/type-registry.js').TypeRegistry} types
   */
  constructor(renderer, types) {
    this.renderer = renderer;
    this.types = types;
  }

  /**
   * The markup of a page, without the document shell.
   * @param {Object} page - a delivered page
   * @param {Object} [options] - { shared, locale }
   */
  renderPage(page, options = {}) {
    return this.renderNode('page', page, null, options);
  }

  /**
   * The markup of an item; empty for an item delivered as data.
   * @param {Object} item - a delivered item
   * @param {Object} [options] - { shared, locale }
   */
  renderItem(item, options = {}) {
    return this.renderNode('item', item, null, options);
  }

  renderNode(kind, node, root, options) {
    const type = this.types.get(kind, kind === 'page' && node.type === undefined ? 'default' : node.type);
    if (!type || type.delivery === 'data') {
      return '';
    }
    const context = this.contextOf(type, node, root, options);
    return this.renderer.render(type.template, context, { root: root || context, shared: options.shared, locale: options.locale });
  }

  /**
   * The context of the template of a page or item: its data and its slots as bound by its type.
   */
  contextOf(type, node, root, options) {
    const data = node.data && typeof node.data === 'object' && !Array.isArray(node.data) ? node.data : {};
    const context = { ...data };
    const selected = node.selected && typeof node.selected === 'object' ? node.selected : {};
    const bindings = type.selectionBindings || {};
    for (const property of type.selections || []) {
      if (property in context) {
        const picked = selected[property] && Array.isArray(selected[property].entries) ? selected[property].entries : [];
        bindSelection(context, property, picked.map(entryOf), bindings[property]);
      }
    }
    // Children render with the page data as root; for a node rendered on its own, its context is the root
    const childRoot = root || context;
    const slots = node.slots && typeof node.slots === 'object' ? node.slots : {};
    for (const [name, binding] of Object.entries(type.slots || {})) {
      const children = (Array.isArray(slots[name]) ? slots[name] : [])
        .map(child => ({ child, markup: this.renderNode('item', child, childRoot, options) }))
        .filter(({ markup }) => markup !== '');
      const key = binding.key || name;
      if (binding.as === 'list') {
        const entryKey = binding.entryKey || 'markup';
        context[key] = children.map(({ child, markup }) => {
          const entry = shapedEntry(child, binding.entryBase, binding.entryData);
          entry[entryKey] = this.renderer.safe(markup);
          return entry;
        });
      } else {
        context[key] = this.renderer.safe(children.map(({ markup }) => markup).join(''));
      }
    }
    return context;
  }
}

/**
 * An entry shaped from a source (a child of a slot, or a picked entry): a copy of the object at
 * the base path, if it is a plain object, with the values named by entryData set over it at their
 * keys (dotted for nested positions). A value the source lacks is left out. The source is not
 * changed.
 * @param {Object} source
 * @param {string} [entryBase] - e.g. data.teaser
 * @param {Object} [entryData] - entry key -> path, e.g. { url: 'path', 'kicker.docType': 'data.teaser.docType' }
 */
export function shapedEntry(source, entryBase, entryData) {
  const base = entryBase === undefined ? undefined : valueAt(source, entryBase);
  const entry = isPlainObject(base) ? structuredClone(base) : {};
  for (const [key, path] of Object.entries(entryData || {})) {
    const value = valueAt(source, path);
    if (value !== undefined) {
      setAt(entry, key, value === null || typeof value !== 'object' ? value : structuredClone(value));
    }
  }
  return entry;
}

/**
 * Puts the entries a selection picked into the context, as its binding says: under its key (the
 * property's name by default), as a list or as the first entry alone (left out when there is
 * none), and shaped when the binding states a base or entry values.
 */
function bindSelection(context, property, entries, binding) {
  if (!binding) {
    context[property] = entries;
    return;
  }
  const shaped = binding.entryBase === undefined && binding.entryData === undefined
    ? entries
    : entries.map(entry => shapedEntry(entry, binding.entryBase, binding.entryData));
  const key = binding.key || property;
  if (key !== property) {
    delete context[property];
  }
  if (binding.as === 'one') {
    if (shaped.length) {
      context[key] = shaped[0];
    } else {
      delete context[key];
    }
  } else {
    context[key] = shaped;
  }
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** An entry of a selection as a template sees it. */
function entryOf(picked) {
  const entry = { id: picked.id, type: picked.type, data: picked.data === undefined ? {} : picked.data };
  if (picked.path !== undefined) {
    entry.metadata = picked.metadata === undefined ? {} : picked.metadata;
    entry.path = picked.path;
  }
  return entry;
}
