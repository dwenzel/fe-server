/**
 * Unit tests for finding the target of a redirect page in the page tree
 */
import { v4 as uuidv4 } from 'uuid';
import { describe, test, expect } from '@jest/globals';
import { MenuTree } from '../../../../src/services/templates/menus.js';
import { redirectTarget, withQuery, MAX_REDIRECT_STEPS } from '../../../../src/services/content/redirects.js';

const page = (slug, parent, extra = {}) => ({ id: uuidv4(), slug, parent: parent && parent.id, ...extra });

describe('Redirect targets', () => {
  const root = { id: uuidv4(), isRoot: true, slug: '' };

  test('a page id gives the current path of that page, with the default status 307', () => {
    const jobs = page('jobs', root);
    const careers = page('careers', root, { redirect: { page: jobs.id } });
    const tree = new MenuTree([root, careers, jobs]);

    expect(redirectTarget(tree, careers)).toEqual({ location: '/jobs', status: 307 });
  });

  test('firstChild gives the first child in menu order, hidden ones included', () => {
    const careers = page('careers', root, { redirect: { firstChild: true, status: 302 } });
    const second = page('jobs', careers, { navigation: { position: 2 } });
    const first = page('about', careers, { navigation: { position: 1, hidden: true } });
    const tree = new MenuTree([root, careers, second, first]);

    expect(redirectTarget(tree, careers)).toEqual({ location: '/careers/about', status: 302 });
  });

  test('an address is used as it is', () => {
    const partner = page('partner', root, { redirect: { url: 'https://partner.example.org/', status: 301 } });

    expect(redirectTarget(new MenuTree([root, partner]), partner)).toEqual({ location: 'https://partner.example.org/', status: 301 });
  });

  test('a chain of redirect pages is followed, with the status of the first', () => {
    const c = page('c', root);
    const b = page('b', root, { redirect: { page: c.id, status: 301 } });
    const a = page('a', root, { redirect: { page: b.id } });

    expect(redirectTarget(new MenuTree([root, a, b, c]), a)).toEqual({ location: '/c', status: 307 });
  });

  test('no target: not stored, no child, unreachable, a loop, too many steps', () => {
    const missing = page('missing', root, { redirect: { page: uuidv4() } });
    const empty = page('empty', root, { redirect: { firstChild: true } });
    const loose = { id: uuidv4(), parent: uuidv4(), slug: 'loose' };
    const toLoose = page('to-loose', root, { redirect: { page: loose.id } });
    const a = page('a', root);
    const b = page('b', root, { redirect: { page: a.id } });
    a.redirect = { page: b.id };
    const self = page('self', root);
    self.redirect = { firstChild: true };
    const tree = new MenuTree([root, missing, empty, loose, toLoose, a, b, self]);

    for (const redirectPage of [missing, empty, toLoose, a]) {
      expect(redirectTarget(tree, redirectPage)).toBeNull();
    }

    // A chain of MAX_REDIRECT_STEPS redirect pages reaches its target, one more does not
    const end = page('end', root);
    const chain = [end];
    for (let index = 0; index <= MAX_REDIRECT_STEPS; index += 1) {
      chain.push(page(`step-${index}`, root, { redirect: { page: chain[chain.length - 1].id } }));
    }
    const long = new MenuTree([root, ...chain]);
    expect(redirectTarget(long, chain[MAX_REDIRECT_STEPS])).toEqual({ location: '/end', status: 307 });
    expect(redirectTarget(long, chain[MAX_REDIRECT_STEPS + 1])).toBeNull();
  });

  test('the query string is appended, before a fragment', () => {
    expect(withQuery('/jobs', '')).toBe('/jobs');
    expect(withQuery('/jobs', 'ref=menu')).toBe('/jobs?ref=menu');
    expect(withQuery('https://example.org/?a=1#top', 'ref=menu')).toBe('https://example.org/?a=1&ref=menu#top');
  });
});
