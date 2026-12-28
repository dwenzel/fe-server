/**
 * Unit tests: views declared by a template set (checks, requests, answers)
 */
import { describe, test, expect, jest } from '@jest/globals';
import { TypeRegistry } from '../../../../src/services/types/type-registry.js';
import { LocalePolicy } from '../../../../src/services/content/locales.js';
import { checkViews, checkViewTypes, requestOf, Views, ViewRequestError } from '../../../../src/services/views/views.js';

const registry = new TypeRegistry([
  { name: 'article', kind: 'page', schema: { type: 'object', properties: { sortDate: { type: 'integer' }, archived: { type: 'boolean' } } }, slots: { main: {} } },
  { name: 'press', kind: 'page', base: 'article' },
  { name: 'news', kind: 'item', schema: { type: 'object', properties: { date: { type: 'string' } } } }
]);

const MEDIA = {
  selection: { pick: 'pages', type: ['article', 'press'], order: [{ property: 'data.sortDate', direction: 'desc' }], limit: 1000 },
  parameters: {
    selection: { to: 'type', list: true, values: { 301: 'article', 304: 'press' } },
    archive: { to: 'filter', property: 'data.archived', values: { 1: true, 0: false } },
    locale: { to: 'locale' },
    page: { to: 'offset' },
    size: { to: 'limit' },
    siteId: { ignore: true }
  },
  entries: { entryBase: 'data.mediaEntry', entryData: { 'link.href': 'path' } },
  answer: { entries: 'data', total: 'numFound', values: { version: 1 }, shared: { settings: 'mediaLibrary.settings' } }
};

const OPTIONS = { maxItems: 2000, shared: ['mediaLibrary'] };

describe('checkViews', () => {
  test('accepts a complete declaration and one with fixed answers only', () => {
    expect(checkViews({ media: MEDIA, 'media-filters': { answer: { shared: { filters: 'mediaLibrary.filters' } } } }, OPTIONS)).toEqual([]);
  });

  test('refuses a value that is not an object', () => {
    expect(checkViews([], OPTIONS)).toEqual(['manifest entry "views" must be an object of view names and their declarations']);
    expect(checkViews({ media: 'x' }, OPTIONS)).toEqual(['view media must be an object']);
  });

  test('refuses names that cannot be part of the address', () => {
    expect(checkViews({ Media: {} }, OPTIONS)[0]).toMatch(/^view Media: the name must be lower case/);
    expect(checkViews({ 'media--en': {} }, OPTIONS)[0]).toMatch(/^view media--en: the name/);
  });

  test('names unknown options of the view, a parameter, the entries and the answer', () => {
    const problems = checkViews({
      media: { ...MEDIA, extra: 1, parameters: { a: { to: 'type', foo: 1 } }, entries: { entryBase: 'data', bar: 1 }, answer: { baz: 1 } }
    }, OPTIONS);
    expect(problems).toEqual(expect.arrayContaining([
      expect.stringMatching(/^view media has the unknown key "extra"/),
      expect.stringMatching(/^view media: parameter a has the unknown key "foo"/),
      expect.stringMatching(/^view media: entries has the unknown key "bar"/),
      expect.stringMatching(/^view media: answer has the unknown key "baz"/)
    ]));
  });

  test('refuses a limit above the maximum', () => {
    expect(checkViews({ media: { ...MEDIA, selection: { ...MEDIA.selection, limit: 2001 } } }, OPTIONS))
      .toEqual(['view media: limit 2001 is above the maximum of 2000 entries (VIEW_MAX_ITEMS)']);
    expect(checkViews({ media: MEDIA }, { ...OPTIONS, maxItems: 500 })).toEqual(['view media: limit 1000 is above the maximum of 500 entries (VIEW_MAX_ITEMS)']);
  });

  test('refuses a malformed locale', () => {
    expect(checkViews({ media: { ...MEDIA, locale: 'not a locale' } }, OPTIONS)[0]).toMatch(/^view media: locale must be/);
  });

  test('checks parameter bindings', () => {
    const problems = name => checkViews({ media: { ...MEDIA, parameters: { [name]: PARAMS[name] } } }, OPTIONS);
    const PARAMS = {
      target: { to: 'order' },
      filter: { to: 'filter' },
      property: { to: 'type', property: 'x' },
      list: { to: 'limit', list: true },
      listKind: { to: 'type', list: 'yes' },
      empty: { to: 'type', values: {} },
      limitValues: { to: 'limit', values: { a: 1 } },
      typeValue: { to: 'type', values: { a: 1 } },
      filterValue: { to: 'filter', property: 'data.x', values: { a: {} } },
      localeValue: { to: 'locale', values: { en: 'not a locale' } },
      ignored: { ignore: true, to: 'type' },
      ignoreFalse: { ignore: false }
    };
    expect(problems('target')[0]).toMatch(/parameter target: to must be one of: type, filter, limit, offset, locale/);
    expect(problems('filter')[0]).toMatch(/parameter filter: a filter needs property/);
    expect(problems('property')[0]).toMatch(/parameter property: property applies only to a filter/);
    expect(problems('list')[0]).toMatch(/parameter list: list applies only to the type and a filter/);
    expect(problems('listKind')[0]).toMatch(/parameter listKind: list must be true or false/);
    expect(problems('empty')[0]).toMatch(/parameter empty: values must map/);
    expect(problems('limitValues')[0]).toMatch(/parameter limitValues: values do not apply to the limit/);
    expect(problems('typeValue')[0]).toMatch(/parameter typeValue: the value "a" must map to a type name/);
    expect(problems('filterValue')[0]).toMatch(/parameter filterValue: the value "a" must map to text, a number or a boolean/);
    expect(problems('localeValue')[0]).toMatch(/parameter localeValue: the value "en" maps to "not a locale", which is not a locale/);
    expect(problems('ignored')[0]).toMatch(/parameter ignored: an ignored parameter has no other options/);
    expect(problems('ignoreFalse')[0]).toMatch(/parameter ignoreFalse: ignore must be true/);
  });

  test('refuses two parameters that set the same part', () => {
    const parameters = { a: { to: 'type' }, b: { to: 'type' }, c: { to: 'filter', property: 'data.x' }, d: { to: 'filter', property: 'data.y' } };
    expect(checkViews({ media: { ...MEDIA, parameters } }, OPTIONS)).toEqual(['view media: the parameters a and b both set the type']);
  });

  test('a view without selection binds only the locale and names no entries', () => {
    const problems = checkViews({
      filters: { parameters: { type: { to: 'type' }, lang: { to: 'locale' } }, entries: { entryBase: 'data' }, answer: { entries: 'data', total: 'n' } }
    }, OPTIONS);
    expect(problems).toEqual([
      'view filters: parameter type: sets the type, but the view has no selection',
      'view filters: entries needs a selection',
      'view filters: answer: entries needs a selection',
      'view filters: answer: total needs a selection'
    ]);
  });

  test('checks the entry options with the rules of selection bindings', () => {
    expect(checkViews({ media: { ...MEDIA, entries: { entryBase: 'slots', entryData: { 'a..b': 'path', c: 'nowhere' } } } }, OPTIONS)).toEqual([
      'view media: entries: entryBase must be id, type, path, or data or metadata followed by property names',
      'view media: entries: entryData key "a..b" must be property names separated by dots',
      'view media: entries: entryData c: path must be id, type, path, or data or metadata followed by property names'
    ]);
  });

  test('refuses answer keys that collide, contain dots or read undeclared shared data', () => {
    expect(checkViews({ media: { ...MEDIA, answer: { entries: 'data', total: 'data' } } }, OPTIONS))
      .toEqual(['view media: answer: the key "data" is given more than once']);
    expect(checkViews({ media: { ...MEDIA, answer: { values: { entries: 1 } } } }, OPTIONS))
      .toEqual(['view media: answer: the key "entries" is given more than once']);
    expect(checkViews({ media: { ...MEDIA, answer: { entries: 'a.b', values: { 'c.d': 1 } } } }, OPTIONS)).toEqual([
      'view media: answer: entries must name a key, without dots',
      'view media: answer: the key "c.d" must be non-empty and without dots'
    ]);
    expect(checkViews({ media: { ...MEDIA, answer: { shared: { s: 'other.settings', t: 'mediaLibrary..x', u: 3 } } } }, OPTIONS)).toEqual([
      'view media: answer: shared s reads "other", which is not shared data of the set',
      'view media: answer: shared t must be a shared document, optionally followed by property names',
      'view media: answer: shared u must be a shared document, optionally followed by property names'
    ]);
  });
});

describe('checkViewTypes', () => {
  test('accepts selections and value maps of defined types', () => {
    expect(checkViewTypes({ media: MEDIA, fixed: {} }, registry)).toEqual([]);
  });

  test('names an invalid selection, an undefined type and a mapped type the set does not define', () => {
    expect(checkViewTypes({ a: { selection: { pick: 'everything' } } }, registry)[0]).toMatch(/^view a: selection/);
    expect(checkViewTypes({ b: { selection: { pick: 'pages', type: 'nothing' } } }, registry)).toEqual(['view b: selection/type undefined page type "nothing"']);
    expect(checkViewTypes({ c: { ...MEDIA, parameters: { selection: { to: 'type', values: { 1: 'news' } } } } }, registry))
      .toEqual(['view c: parameter selection maps "1" to the page type "news", which the set does not define']);
  });
});

describe('requestOf', () => {
  const params = query => new URLSearchParams(query);

  test('without parameters: the declared selection with its limit', () => {
    const { selection, locale } = requestOf(MEDIA, params(''), 2000);
    expect(selection).toEqual(MEDIA.selection);
    expect(selection).not.toBe(MEDIA.selection);
    expect(locale).toBeNull();
  });

  test('a view without limit answers at most the maximum', () => {
    const { selection } = requestOf({ selection: { pick: 'pages' } }, params(''), 2000);
    expect(selection.limit).toBe(2000);
  });

  test('maps listed types, filter values, offset, limit and locale; ignores what is declared ignored', () => {
    const { selection, locale } = requestOf(MEDIA, params('selection=304,301,304&archive=1&page=10&size=5&locale=en-us&siteId=7'), 2000);
    expect(selection.type).toEqual(['press', 'article']);
    expect(selection.filter).toEqual([{ property: 'data.archived', equals: true }]);
    expect(selection.offset).toBe(10);
    expect(selection.limit).toBe(5);
    expect(locale).toBe('en-US');
  });

  test('a single listed value stays a single type; a listed filter compares with in', () => {
    const view = { selection: { pick: 'items' }, parameters: { t: { to: 'type', list: true }, c: { to: 'filter', property: 'data.c', list: true } } };
    const { selection } = requestOf(view, params('t=news&c=a,b'), 2000);
    expect(selection.type).toBe('news');
    expect(selection.filter).toEqual([{ property: 'data.c', in: ['a', 'b'] }]);
  });

  test('the locale: parameter, else the view, else the default', () => {
    expect(requestOf({ locale: 'de-de' }, params(''), 10).locale).toBe('de-DE');
    expect(requestOf({}, params(''), 10, { defaultLocale: 'de-DE' }).locale).toBe('de-DE');
    expect(requestOf({ locale: 'de-DE', parameters: { l: { to: 'locale', values: { en: 'en-US' } } } }, params('l=en'), 10).locale).toBe('en-US');
  });

  test('refuses what the view does not accept, naming the parameter', () => {
    const refused = query => {
      try {
        requestOf(MEDIA, params(query), 2000, { localePolicy: new LocalePolicy(['de-DE', 'en-US']) });
      } catch (error) {
        expect(error).toBeInstanceOf(ViewRequestError);
        return error.violations;
      }
      throw new Error('not refused');
    };
    expect(refused('foo=1')).toEqual([{ location: 'foo', message: 'unknown parameter "foo"' }]);
    expect(refused('selection=999')).toEqual([{ location: 'selection', message: 'selection does not accept "999"' }]);
    expect(refused('selection=,')).toEqual([{ location: 'selection', message: 'selection must not be empty' }]);
    expect(refused('page=-1')).toEqual([{ location: 'page', message: 'page must be a whole number' }]);
    expect(refused('size=2001')).toEqual([{ location: 'size', message: 'size must be at most 2000' }]);
    expect(refused('archive=1&archive=0')).toEqual([{ location: 'archive', message: 'archive may be given once' }]);
    expect(refused('locale=fr-FR')[0].message).toMatch(/^locale: locale "fr-FR" is not one of the locales of this site/);
    expect(refused('locale=%%')[0].location).toBe('locale');
  });
});

describe('Views', () => {
  const pages = [
    { id: 'a', type: 'article', path: '/news/x', data: { mediaEntry: { title: 'X', categories: [17] } }, metadata: {} },
    { id: 'b', type: 'press', path: '/news/y', data: {}, metadata: {} }
  ];
  const shared = {
    'mediaLibrary:en-US': { settings: { imageFallbacks: ['en'] }, filters: [{ id: 'en' }] },
    'mediaLibrary:': { settings: { imageFallbacks: ['none'] }, filters: [{ id: 'none' }] }
  };
  const make = (declarations, localePolicy) => {
    const resolver = { resolve: jest.fn(async () => ({ total: 7, entries: pages })) };
    const repository = { getShared: jest.fn(async (name, locale) => shared[`${name}:${locale ?? ''}`] ?? null) };
    const views = new Views(declarations, { resolver, types: registry, repository, maxItems: 2000, localePolicy });
    return { views, resolver, repository };
  };

  test('knows its declared views only', () => {
    const { views } = make({ media: MEDIA });
    expect(views.has('media')).toBe(true);
    expect(views.has('other')).toBe(false);
    expect(views.has('constructor')).toBe(false);
    expect(new Views(undefined, {}).has('media')).toBe(false);
  });

  test('shapes entries and builds the wrapper', async () => {
    const { views, resolver } = make({ media: MEDIA });
    const answer = await views.answer('media', new URLSearchParams('selection=301'));
    expect(resolver.resolve).toHaveBeenCalledWith(expect.objectContaining({ type: 'article', limit: 1000 }), undefined);
    expect(answer).toEqual({
      data: [{ title: 'X', categories: [17], link: { href: '/news/x' } }, { link: { href: '/news/y' } }],
      numFound: 7,
      version: 1,
      settings: { imageFallbacks: ['none'] }
    });
  });

  test('without entry options: the entries as the selection picked them, under entries', async () => {
    const { views } = make({ list: { selection: { pick: 'pages', type: 'article' } } });
    expect(await views.answer('list', new URLSearchParams(''))).toEqual({ entries: pages });
  });

  test('reads pages and shared documents in the locale; the first locale of the site by default', async () => {
    const { views, resolver } = make({ media: MEDIA }, new LocalePolicy(['en-US', 'de-DE']));
    const answer = await views.answer('media', new URLSearchParams(''));
    expect(resolver.resolve).toHaveBeenCalledWith(expect.any(Object), { locale: 'en-US' });
    expect(answer.settings).toEqual({ imageFallbacks: ['en'] });
    await views.answer('media', new URLSearchParams('locale=de-DE'));
    expect(resolver.resolve).toHaveBeenLastCalledWith(expect.any(Object), { locale: 'de-DE' });
  });

  test('a view without selection answers with shared parts only; missing documents and paths are left out', async () => {
    const { views, resolver } = make({
      filters: { locale: 'en-US', answer: { shared: { filters: 'mediaLibrary.filters', all: 'mediaLibrary', none: 'mediaLibrary.nothing', gone: 'missing.x' } } }
    });
    const answer = await views.answer('filters', new URLSearchParams(''));
    expect(resolver.resolve).not.toHaveBeenCalled();
    expect(answer).toEqual({ filters: [{ id: 'en' }], all: shared['mediaLibrary:en-US'] });
  });

  test('refuses a request whose selection is not valid, naming the part', async () => {
    const { views } = make({ media: { selection: { pick: 'pages' }, parameters: { t: { to: 'type' } } } });
    await expect(views.answer('media', new URLSearchParams('t=nothing'))).rejects.toMatchObject({
      violations: [{ location: 'type', message: 'undefined page type "nothing"' }]
    });
  });
});
