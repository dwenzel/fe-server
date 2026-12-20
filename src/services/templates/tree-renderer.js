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
 * renders the entries.
 */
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
   * @param {Object} [options] - { shared }
   */
  renderPage(page, options = {}) {
    return this.renderNode('page', page, null, options);
  }

  /**
   * The markup of an item; empty for an item delivered as data.
   * @param {Object} item - a delivered item
   * @param {Object} [options] - { shared }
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
    return this.renderer.render(type.template, context, { root: root || context, shared: options.shared });
  }

  /**
   * The context of the template of a page or item: its data and its slots as bound by its type.
   */
  contextOf(type, node, root, options) {
    const data = node.data && typeof node.data === 'object' && !Array.isArray(node.data) ? node.data : {};
    const context = { ...data };
    const selected = node.selected && typeof node.selected === 'object' ? node.selected : {};
    for (const property of type.selections || []) {
      if (property in context) {
        const entries = selected[property] && Array.isArray(selected[property].entries) ? selected[property].entries : [];
        context[property] = entries.map(entryOf);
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
        context[key] = children.map(({ child, markup }) => ({
          ...valuesOf(child, binding.entryData),
          [entryKey]: this.renderer.safe(markup)
        }));
      } else {
        context[key] = this.renderer.safe(children.map(({ markup }) => markup).join(''));
      }
    }
    return context;
  }
}

/**
 * The values a list binding names for the entry of a child: entry key -> path (id, type, data.a.b).
 * A value the child lacks is left out.
 */
function valuesOf(child, entryData) {
  const values = {};
  for (const [key, path] of Object.entries(entryData || {})) {
    let value = child;
    for (const segment of path.split('.')) {
      value = value !== null && typeof value === 'object' && Object.hasOwn(value, segment) ? value[segment] : undefined;
    }
    if (value !== undefined) {
      values[key] = value;
    }
  }
  return values;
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
