/**
 * Unit tests: the helpers omit and pick give a template an object with fewer properties, so a list
 * can show shared items with some of their parts left out; object builds a new one from named values
 */
import { describe, test, expect } from '@jest/globals';
import { HANDLEBARS_HELPERS } from '../../../../src/services/templates/handlebars-helpers.js';
import { HandlebarsSetRenderer } from '../../../../src/services/templates/handlebars-set-renderer.js';

// Handlebars passes an options object as the last argument of a helper
const options = { hash: {}, data: {} };
const { omit, pick } = HANDLEBARS_HELPERS;
const contact = { title: 'Dr.', firstName: 'Ada', picture: { src: '/ada.jpg' }, contactEmail: { url: 'mailto:ada@example.org' }, contactPhone: '123' };

describe('omit and pick', () => {
  test('omit leaves out the properties named as arguments, as a list, or both', () => {
    expect(omit(contact, 'picture', options)).toEqual({ title: 'Dr.', firstName: 'Ada', contactEmail: contact.contactEmail, contactPhone: '123' });
    expect(omit(contact, ['contactEmail', 'contactPhone'], options)).toEqual({ title: 'Dr.', firstName: 'Ada', picture: contact.picture });
    expect(omit(contact, ['contactEmail'], 'contactPhone', [['picture']], options)).toEqual({ title: 'Dr.', firstName: 'Ada' });
  });

  test('pick keeps only the named properties', () => {
    expect(pick(contact, 'title', 'firstName', options)).toEqual({ title: 'Dr.', firstName: 'Ada' });
    expect(pick(contact, ['title', 'unknown'], options)).toEqual({ title: 'Dr.' });
  });

  test('without names, or with unknown ones, omit keeps everything and pick nothing', () => {
    expect(omit(contact, options)).toEqual(contact);
    expect(omit(contact, 'unknown', options)).toEqual(contact);
    expect(pick(contact, options)).toEqual({});
  });

  test('the object passed in stays unchanged', () => {
    const before = JSON.parse(JSON.stringify(contact));
    omit(contact, 'picture', options);
    pick(contact, 'title', options);
    expect(contact).toEqual(before);
  });

  test.each([undefined, null, 'text', 3, ['a']])('gives an empty object for %j', value => {
    expect(omit(value, 'a', options)).toEqual({});
    expect(pick(value, 'a', options)).toEqual({});
  });
});

describe('object', () => {
  const { object } = HANDLEBARS_HELPERS;

  test('gives its named arguments as a new object', () => {
    const hash = { headline: 'News', count: 3, tags: ['a'] };
    const result = object({ hash, data: {} });
    expect(result).toEqual(hash);
    expect(result).not.toBe(hash);
  });

  test('gives an empty object without named arguments', () => {
    expect(object({ hash: {}, data: {} })).toEqual({});
    expect(object()).toEqual({});
  });

  test('nests, with values from other helpers, in a template', () => {
    const templates = new HandlebarsSetRenderer(new Map(Object.entries({
      '@list': '{{#each entries}}{{render "@teaser" (object headline=teaser.headline kicker=(object docType=teaser.docType publicationDate=(formatDate teaser.publicationDate "dd.MM.yy")))}}{{/each}}',
      '@teaser': '{{headline}} | {{kicker.docType}} | {{kicker.publicationDate}}'
    })));
    const entry = { teaser: { headline: 'Report', docType: 'Study', publicationDate: '2027-03-12' } };

    expect(templates.render('@list', { entries: [entry] })).toBe('Report | Study | 12.03.27');
  });

  test('passes an empty object to a template when called without arguments', () => {
    const templates = new HandlebarsSetRenderer(new Map(Object.entries({
      '@outer': '{{render "@inner" (object)}}',
      '@inner': '[{{headline}}]'
    })));

    expect(templates.render('@outer', { headline: 'not passed on' })).toBe('[]');
  });
});

describe('a shared contact in two lists', () => {
  const templates = new HandlebarsSetRenderer(new Map(Object.entries({
    '@list': '<ul>{{#each contacts}}<li>{{render "@box" (omit this ../hide)}}</li>{{/each}}</ul>',
    '@box': '{{firstName}}{{#if picture}} [picture]{{/if}}{{#if contactEmail}} [email]{{/if}}{{#if contactPhone}} [phone]{{/if}}'
  })));

  test('each list shows the parts it does not hide', () => {
    expect(templates.render('@list', { hide: ['contactEmail', 'contactPhone'], contacts: [contact] })).toBe('<ul><li>Ada [picture]</li></ul>');
    expect(templates.render('@list', { hide: [], contacts: [contact] })).toBe('<ul><li>Ada [picture] [email] [phone]</li></ul>');
    expect(templates.render('@list', { contacts: [contact] })).toBe('<ul><li>Ada [picture] [email] [phone]</li></ul>');
  });
});
