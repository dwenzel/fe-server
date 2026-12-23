/**
 * Unit tests for the Solr search engine adapter, against a stubbed HTTP server
 */
import http from 'node:http';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, test, expect, beforeAll, afterAll, beforeEach } from '@jest/globals';
import { SolrSearchEngine, SCHEMA_NAME, escapeQuery, languageOf } from '../../../../src/services/search/engines/solr-engine.js';
import { SearchUnavailable, MARK_START, MARK_END } from '../../../../src/services/search/engines/search-engine.js';

describe('Solr search engine', () => {
  let server;
  let url;
  let requests;
  let respond;

  beforeAll(async () => {
    server = http.createServer((request, response) => {
      const chunks = [];
      request.on('data', chunk => chunks.push(chunk));
      request.on('end', () => {
        const recorded = { method: request.method, url: new URL(request.url, 'http://stub'), headers: request.headers, body: Buffer.concat(chunks) };
        requests.push(recorded);
        const { status = 200, body = {}, delay = 0 } = respond(recorded) || {};
        setTimeout(() => {
          response.writeHead(status, { 'content-type': 'application/json' });
          response.end(typeof body === 'string' ? body : JSON.stringify(body));
        }, delay);
      });
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    url = `http://127.0.0.1:${server.address().port}/solr/fortlet`;
  });

  afterAll(async () => {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  });

  beforeEach(() => {
    requests = [];
    respond = () => ({ body: { responseHeader: { status: 0 } } });
  });

  const engine = (options = {}) => new SolrSearchEngine({ url: `${url}/`, timeout: 500, ...options });
  const form = recorded => new URLSearchParams(recorded.body.toString());

  test('sends documents as JSON updates, with text fields per language and stored fields for hits', async () => {
    await engine().upsert([
      { key: 'page:a', kind: 'page', id: 'a', type: 'article', locale: 'de-DE', address: '/a', section: 's', title: 'Wärme', text: 'Text', summary: 'Kurz', date: '2026-12-01', image: '/i.jpg', filters: { category: ['technik'] }, fields: { date: '2026-12-01' } },
      { key: 'item:n', kind: 'item', id: 'n', type: 'news', locale: null, address: null, section: null, title: 'News', text: 'Body', filters: {}, fields: {} },
      { key: 'file:f', kind: 'file', id: 'f', type: 'application/pdf', locale: 'en-GB', address: '/files/f/x.pdf', section: null, title: 'x.pdf', text: '', filters: {}, fields: {}, referrers: [{ key: 'page:a', address: '/a', title: 'Wärme' }] }
    ]);

    expect(requests).toHaveLength(1);
    expect(requests[0].method).toBe('POST');
    expect(requests[0].url.pathname).toBe('/solr/fortlet/update');
    expect(requests[0].url.searchParams.get('commitWithin')).toBe('1000');
    expect(requests[0].headers['content-type']).toBe('application/json');
    expect(JSON.parse(requests[0].body.toString())).toEqual([
      {
        id: 'page:a', kind: 'page', doc_id: 'a', type: 'article', locale: 'de-DE', address: '/a', section: 's', hit_date: '2026-12-01', image: '/i.jpg',
        hit_title: 'Wärme', title_de: 'Wärme', text_de: 'Text', summary: 'Kurz', summary_de: 'Kurz', filter_category: ['technik'], fields_json: '{"date":"2026-12-01"}'
      },
      { id: 'item:n', kind: 'item', doc_id: 'n', type: 'news', locale: '-', hit_title: 'News', title_general: 'News', text_general: 'Body', fields_json: '{}' },
      {
        id: 'file:f', kind: 'file', doc_id: 'f', type: 'application/pdf', locale: 'en-GB', address: '/files/f/x.pdf', hit_title: 'x.pdf', title_en: 'x.pdf', text_en: '',
        fields_json: '{}', referrers_json: '[{"key":"page:a","address":"/a","title":"Wärme"}]'
      }
    ]);
  });

  test('deletes by key; sends nothing for empty lists', async () => {
    await engine().remove(['page:a', 'file:f']);
    await engine().remove([]);
    await engine().upsert([]);

    expect(requests).toHaveLength(1);
    expect(JSON.parse(requests[0].body.toString())).toEqual({ delete: ['page:a', 'file:f'] });
  });

  test('removes all documents but those named, paging through the ids', async () => {
    respond = recorded => {
      if (recorded.url.pathname.endsWith('/select')) {
        const cursor = recorded.url.searchParams.get('cursorMark');
        return cursor === '*'
          ? { body: { response: { docs: [{ id: 'page:a' }, { id: 'page:old' }] }, nextCursorMark: 'c1' } }
          : { body: { response: { docs: [{ id: 'item:gone' }] }, nextCursorMark: 'c1' } };
      }
      return { body: {} };
    };

    await engine().removeAllExcept(['page:a', 'page:new']);

    expect(requests.map(recorded => recorded.url.searchParams.get('cursorMark')).filter(Boolean)).toEqual(['*', 'c1']);
    expect(JSON.parse(requests.at(-1).body.toString())).toEqual({ delete: ['page:old', 'item:gone'] });
  });

  test('queries with edismax, all terms required, field queries off, filters as term queries by reference', async () => {
    respond = () => ({ body: { response: { numFound: 0, docs: [] } } });

    await engine().query({
      text: 'heat title:x', locale: 'de-DE', types: ['article', "news') OR x"], section: 'energy', filters: { category: '{!lucene}*:*' },
      filterNames: ['category'], page: 3, size: 10
    });

    const parameters = form(requests[0]);
    expect(requests[0].method).toBe('POST');
    expect(requests[0].url.pathname).toBe('/solr/fortlet/select');
    expect(parameters.get('q')).toBe('heat title\\:x');
    expect(parameters.get('defType')).toBe('edismax');
    expect(parameters.get('q.op')).toBe('AND');
    expect(parameters.get('uf')).toBe('-*');
    expect(parameters.get('qf')).toBe('title_de^10 title_general^10 summary_de^3 summary_general^3 text_de text_general');
    expect(parameters.get('start')).toBe('20');
    expect(parameters.get('rows')).toBe('10');
    const filters = parameters.getAll('fq');
    expect(filters).toEqual([
      '{!bool tag=locale should=$v1 should=$v2}',
      '{!bool tag=type should=$v3 should=$v4}',
      '{!term f=section v=$v5}',
      '{!tag=category}{!term f=filter_category v=$v6}'
    ]);
    expect([1, 2, 3, 4].map(n => [parameters.get(`v${n}`), parameters.get(`w${n}`)])).toEqual([
      ['{!term f=locale v=$w1}', 'de-DE'],
      ['{!term f=locale v=$w2}', '-'],
      ['{!term f=type v=$w3}', 'article'],
      ['{!term f=type v=$w4}', "news') OR x"]
    ]);
    expect(parameters.get('v5')).toBe('energy');
    expect(parameters.get('v6')).toBe('{!lucene}*:*');
    expect(parameters.getAll('facet.field')).toEqual(['{!ex=type}type', '{!ex=category}filter_category']);
    expect(parameters.get('hl.tag.pre')).toBe(MARK_START);
    expect(parameters.get('hl.tag.post')).toBe(MARK_END);
  });

  test('without a locale, searches the fields of every language', async () => {
    respond = () => ({ body: { response: { numFound: 0, docs: [] } } });

    await engine().query({ text: 'wind', page: 1, size: 5, filterNames: [] });

    expect(form(requests[0]).get('qf')).toBe('title_de^10 title_en^10 title_general^10 summary_de^3 summary_en^3 summary_general^3 text_de text_en text_general');
    expect(form(requests[0]).getAll('fq')).toEqual([]);
  });

  test('turns the answer into hits with escaped snippets, stored fields and counts', async () => {
    respond = () => ({
      body: {
        response: {
          numFound: 2,
          docs: [
            { id: 'page:a', kind: 'page', doc_id: 'a', type: 'article', address: '/a', hit_title: 'Wärme', summary: 'Kurz', hit_date: '2026-12-01', fields_json: '{"date":"2026-12-01"}' },
            { id: 'file:f', kind: 'file', doc_id: 'f', type: 'application/pdf', address: '/files/f/x.pdf', hit_title: 'x.pdf', fields_json: '{}', referrers_json: '[{"key":"page:a","address":"/a","title":"Wärme"}]' }
          ]
        },
        highlighting: { 'page:a': { text_de: [`Die ${MARK_START}Wärme${MARK_END} <b>der</b> Erde`] }, 'file:f': {} },
        facet_counts: { facet_fields: { type: ['article', 1, 'application/pdf', 1], filter_category: ['technik', 1] } }
      }
    });

    const answer = await engine().query({ text: 'wärme', page: 1, size: 10, filterNames: ['category'] });

    expect(answer).toEqual({
      total: 2,
      hits: [
        { kind: 'page', id: 'a', type: 'article', address: '/a', title: 'Wärme', snippet: 'Die <mark>Wärme</mark> &lt;b&gt;der&lt;/b&gt; Erde', summary: 'Kurz', date: '2026-12-01', fields: { date: '2026-12-01' } },
        { kind: 'file', id: 'f', type: 'application/pdf', address: '/files/f/x.pdf', title: 'x.pdf', snippet: '', fields: {}, referrers: [{ key: 'page:a', address: '/a', title: 'Wärme' }] }
      ],
      counts: { type: { article: 1, 'application/pdf': 1 }, category: { technik: 1 } }
    });
  });

  test('a text without words is not sent', async () => {
    expect(await engine().query({ text: ' -- * ', page: 1, size: 10, filterNames: [] })).toEqual({ total: 0, hits: [], counts: {} });
    expect(requests).toEqual([]);
  });

  test('sends basic authentication when credentials are given', async () => {
    await engine({ credentials: { user: 'fortlet', password: 's3cret' } }).remove(['page:a']);

    expect(requests[0].headers.authorization).toBe(`Basic ${Buffer.from('fortlet:s3cret').toString('base64')}`);
  });

  test('errors, timeouts and unreachable engines throw SearchUnavailable with details for the log only', async () => {
    respond = () => ({ status: 400, body: { error: { msg: 'undefined field foo', code: 400 } } });
    await expect(engine().query({ text: 'x', page: 1, size: 1, filterNames: [] })).rejects.toThrow(new SearchUnavailable('Solr /select: status 400: undefined field foo'));

    respond = () => ({ status: 500, body: 'Internal <html>' });
    await expect(engine().remove(['page:a'])).rejects.toThrow('Solr /update: status 500: Internal <html>');

    respond = () => ({ delay: 300 });
    await expect(engine({ timeout: 50 }).remove(['page:a'])).rejects.toThrow('Solr /update: no answer within 50 ms');

    respond = () => ({ body: 'not json' });
    await expect(engine().remove(['page:a'])).rejects.toThrow('Solr /update: the answer is not JSON');

    const closed = new SolrSearchEngine({ url: 'http://127.0.0.1:1/solr/x', timeout: 500 });
    await expect(closed.remove(['page:a'])).rejects.toBeInstanceOf(SearchUnavailable);
  });

  test('health checks the schema name of the core', async () => {
    respond = () => ({ body: { name: SCHEMA_NAME } });
    expect(await engine().health()).toEqual({ ok: true });
    expect(requests[0].url.pathname).toBe('/solr/fortlet/schema/name');

    respond = () => ({ body: { name: 'default-config' } });
    expect(await engine().health()).toEqual({ ok: false, problem: `the core uses the schema "default-config", expected "${SCHEMA_NAME}" (see docker/solr)` });

    respond = () => ({ status: 404, body: {} });
    expect((await engine().health()).ok).toBe(false);
  });

  describe('files', () => {
    let directory;

    beforeAll(async () => {
      directory = await mkdtemp(path.join(os.tmpdir(), 'solr-extract-'));
    });

    afterAll(async () => {
      await rm(directory, { recursive: true, force: true });
    });

    test('a file is sent to the extracting handler with the fields of its document as literals', async () => {
      const file = path.join(directory, 'report');
      await writeFile(file, '%PDF-1.4 bytes');

      await engine().extract({ path: file, type: 'application/pdf' }, {
        key: 'file:f', kind: 'file', id: 'f', type: 'application/pdf', locale: 'de-DE', address: '/files/f/Bericht.pdf', section: 's', title: 'Bericht.pdf',
        text: '', filters: {}, fields: {}, referrers: [{ key: 'page:a', address: '/a', title: 'A' }]
      });

      const [recorded] = requests;
      expect(recorded.url.pathname).toBe('/solr/fortlet/update/extract');
      expect(recorded.headers['content-type']).toBe('application/pdf');
      expect(recorded.body.toString()).toBe('%PDF-1.4 bytes');
      const parameters = recorded.url.searchParams;
      expect(parameters.get('fmap.content')).toBe('text_de');
      expect(parameters.get('uprefix')).toBe('ignored_');
      expect(parameters.get('literal.id')).toBe('file:f');
      expect(parameters.get('literal.title_de')).toBe('Bericht.pdf');
      expect(parameters.get('literal.locale')).toBe('de-DE');
      expect(parameters.get('literal.referrers_json')).toBe('[{"key":"page:a","address":"/a","title":"A"}]');
      expect(parameters.has('literal.text_de')).toBe(false);
    });
  });

  test('reports its features', () => {
    expect(engine().features()).toEqual({ stemming: true, extraction: true, facets: true, highlighting: true });
  });
});

describe('Solr query text and languages', () => {
  test('escapes syntax term by term and quotes operators', () => {
    expect(escapeQuery('heat pumps')).toBe('heat pumps');
    expect(escapeQuery('a+b (c) "d" e:f g* h? i~ j^2 k/l [m] {n} !o \\p')).toBe('a\\+b \\(c\\) \\"d\\" e\\:f g\\* h\\? i\\~ j\\^2 k\\/l \\[m\\] \\{n\\} \\!o \\\\p');
    expect(escapeQuery('wind AND sun OR NOT rain')).toBe('wind "AND" sun "OR" "NOT" rain');
    expect(escapeQuery('a && b || c - d')).toBe('a b c d');
    expect(escapeQuery('  ')).toBeNull();
  });

  test('a locale chooses German, English or general text fields', () => {
    expect(['de-DE', 'de', 'DE-at', 'en-US', 'fr-FR', null, undefined].map(languageOf)).toEqual(['de', 'de', 'de', 'en', 'general', 'general', 'general']);
  });
});
