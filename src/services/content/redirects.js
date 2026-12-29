/**
 * Redirect pages: pages whose own address answers with a redirect to another page or address
 * (the page property `redirect`, see middleware/pages.js checkRedirect).
 *
 * The target is found when a request is answered, in the page tree of the menus (MenuTree), so it
 * follows every publish: `page` gives the current path of that page, `firstChild` the first child
 * page in menu order, `url` the address itself. A target that is a redirect page too is followed.
 */

/** The status of a redirect page without its own. */
export const DEFAULT_REDIRECT_STATUS = 307;

/** The most redirect pages followed for one answer, the first included. */
export const MAX_REDIRECT_STEPS = 5;

/**
 * The address a redirect page leads to.
 * @param {Object} tree - the page tree (MenuTree, or one that records its reads): byId, paths,
 *   childrenOf
 * @param {Object} page - a page with `redirect`
 * @returns {{ location: string, status: number }|null} null when no target is reachable: it is not
 *   stored or has no address, there is no child, the targets lead back to a page already passed, or
 *   more than MAX_REDIRECT_STEPS redirect pages would be needed
 */
export function redirectTarget(tree, page) {
  const status = page.redirect.status || DEFAULT_REDIRECT_STATUS;
  const passed = new Set([page.id]);
  let current = page;
  for (let step = 0; step < MAX_REDIRECT_STEPS; step += 1) {
    const { redirect } = current;
    if (redirect.url !== undefined) {
      return { location: redirect.url, status };
    }
    const next = redirect.firstChild ? tree.childrenOf(current.id)[0] : tree.byId.get(redirect.page);
    if (!next || !tree.paths.has(next.id) || passed.has(next.id)) {
      return null;
    }
    if (next.redirect === undefined) {
      return { location: tree.paths.get(next.id), status };
    }
    passed.add(next.id);
    current = next;
  }
  return null;
}

/**
 * Appends the query string of a request to a redirect location.
 * @param {string} location
 * @param {string} query - the request's query string, without "?", may be empty
 */
export function withQuery(location, query) {
  if (!query) {
    return location;
  }
  // Before a fragment, if the address has one
  const hash = location.indexOf('#');
  const [base, fragment] = hash === -1 ? [location, ''] : [location.slice(0, hash), location.slice(hash)];
  return `${base}${base.includes('?') ? '&' : '?'}${query}${fragment}`;
}
