/**
 * Functional test for language menus: the example set declares a languages menu (languageSwitch)
 * and draws it when a page has a second language. A German section with an English branch is
 * published; translations name their German original in translationOf.
 * The server under test runs with the example set (TEMPLATE_SET=examples/example-set).
 */
import request from 'supertest';
import { v4 as uuidv4 } from 'uuid';
import { describe, test, expect, beforeAll, afterAll } from '@jest/globals';
import { rootPage } from '../fixtures/test-pages.js';

const API_URL = process.env.API_URL || 'http://localhost:8080';
const API_KEY = process.env.API_KEY || 'test-api-key';

describe('Language menus of the example set', () => {
  const backend = (method, route) => request(API_URL)[method](`/api/v1/backend${route}`).set('X-Api-Key', API_KEY);
  const slug = `languages-${uuidv4()}`;
  const base = `/${slug}`;
  const section = { id: uuidv4(), parent: rootPage.id, slug, name: 'Bereich', locale: 'de-DE' };
  const about = { id: uuidv4(), parent: section.id, slug: 'ueber-uns', name: 'Über uns' };
  const contact = { id: uuidv4(), parent: section.id, slug: 'kontakt', name: 'Kontakt' };
  const english = { id: uuidv4(), parent: section.id, slug: 'en', name: 'English', locale: 'en-US' };
  const aboutEn = { id: uuidv4(), parent: english.id, slug: 'about', name: 'About us', translationOf: about.id };
  const contactEn = { id: uuidv4(), parent: english.id, slug: 'contact', name: 'Contact', translationOf: contact.id };
  const created = [section, about, contact, english, aboutEn, contactEn];
  const extra = [];

  const get = path => request(API_URL).get(path).set('Accept', 'text/html');
  const switchOf = response => {
    expect(response.status).toBe(200);
    const match = response.text.match(/<nav class="language-switch"[^>]*>(.*?)<\/nav>/s);
    return match ? [...match[1].matchAll(/<a href="([^"]+)" hreflang="([^"]+)"[^>]*?( aria-current="page")?>/g)].map(([, href, hreflang, current]) => `${hreflang} ${href}${current ? ' current' : ''}`) : [];
  };

  beforeAll(async () => {
    if ((await backend('get', `/pages/${rootPage.id}`)).status === 404) {
      expect((await backend('post', '/pages').send(rootPage)).status).toBe(201);
    }
    for (const page of created) {
      expect((await backend('post', '/pages').send(page)).status).toBe(201);
    }
  });

  afterAll(async () => {
    for (const page of [...extra, ...created].reverse()) {
      await backend('delete', `/pages/${page.id}`);
    }
  });

  test('the German page lists itself as current and its English translation', async () => {
    expect(switchOf(await get(`${base}/ueber-uns`))).toEqual([`de-DE ${base}/ueber-uns current`, `en-US ${base}/en/about`]);
  });

  test('the English page lists the same group, itself marked current', async () => {
    expect(switchOf(await get(`${base}/en/about`))).toEqual([`de-DE ${base}/ueber-uns`, `en-US ${base}/en/about current`]);
  });

  test('a page without a translation draws no switch', async () => {
    expect(switchOf(await get(base))).toEqual([]);
  });

  test('a new translation reaches the cached original', async () => {
    const page = `${base}/ueber-uns`;
    await get(page);
    expect((await get(page)).headers['x-cache']).toBe('HIT');

    const french = { id: uuidv4(), parent: section.id, slug: 'fr', name: 'Français', locale: 'fr-FR' };
    const aboutFr = { id: uuidv4(), parent: french.id, slug: 'a-propos', name: 'À propos', translationOf: about.id };
    extra.push(french, aboutFr);
    expect((await backend('post', '/pages').send(french)).status).toBe(201);
    expect((await backend('post', '/pages').send(aboutFr)).status).toBe(201);

    expect(switchOf(await get(page))).toEqual([`de-DE ${page} current`, `en-US ${base}/en/about`, `fr-FR ${base}/fr/a-propos`]);
  });

  test('a stored page republished as a translation reaches its original; another group stays cached', async () => {
    const team = { id: uuidv4(), parent: section.id, slug: 'team', name: 'Team' };
    const teamEn = { id: uuidv4(), parent: english.id, slug: 'team', name: 'Team' };
    extra.push(team, teamEn);
    expect((await backend('post', '/pages').send(team)).status).toBe(201);
    expect((await backend('post', '/pages').send(teamEn)).status).toBe(201);

    for (const path of [`${base}/team`, `${base}/kontakt`]) {
      await get(path);
      expect((await get(path)).headers['x-cache']).toBe('HIT');
    }

    expect((await backend('put', `/pages/${teamEn.id}`).send({ ...teamEn, translationOf: team.id })).status).toBe(200);

    const teamPage = await get(`${base}/team`);
    expect(teamPage.headers['x-cache']).toBe('MISS');
    expect(switchOf(teamPage)).toEqual([`de-DE ${base}/team current`, `en-US ${base}/en/team`]);
    expect((await get(`${base}/kontakt`)).headers['x-cache']).toBe('HIT');
  });

  test('a translation moved to another group leaves the switch of the first and joins the second', async () => {
    for (const path of [`${base}/ueber-uns`, `${base}/kontakt`]) {
      await get(path);
      expect((await get(path)).headers['x-cache']).toBe('HIT');
    }

    expect((await backend('put', `/pages/${contactEn.id}`).send({ ...contactEn, translationOf: about.id })).status).toBe(200);

    const aboutPage = await get(`${base}/ueber-uns`);
    const contactPage = await get(`${base}/kontakt`);
    expect([aboutPage.headers['x-cache'], contactPage.headers['x-cache']]).toEqual(['MISS', 'MISS']);
    expect(switchOf(aboutPage)).toContain(`en-US ${base}/en/contact`);
    expect(switchOf(contactPage)).toEqual([]);
  });
});
