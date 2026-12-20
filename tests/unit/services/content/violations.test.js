/**
 * Tests for naming the page or item a violation concerns
 */
import { describe, test, expect } from '@jest/globals';
import { v4 as uuidv4 } from 'uuid';
import { concernedId, pointerSegments, withIds } from '../../../../src/services/content/violations.js';

describe('Violations', () => {
  const [pageId, outerId, innerId, refId] = [uuidv4(), uuidv4(), uuidv4(), uuidv4()];
  const page = {
    id: pageId,
    slots: {
      main: [
        { id: outerId, type: 'columns', slots: { 'left/right': [{ id: innerId, type: 'text' }, { ref: refId }] } },
        { type: 'text' },
        { id: 'not-a-uuid', type: 'text' },
        'x'
      ]
    }
  };

  test('unescapes the segments of a JSON Pointer', () => {
    expect(pointerSegments('')).toEqual([]);
    expect(pointerSegments('/slots/a~1b/0/x~0y')).toEqual(['slots', 'a/b', '0', 'x~y']);
  });

  test('names the innermost page or embedded item on the path', () => {
    expect(concernedId(page, '/data/title')).toBe(pageId);
    expect(concernedId(page, '/slots/main')).toBe(pageId);
    expect(concernedId(page, '/slots/main/0')).toBe(outerId);
    expect(concernedId(page, '/slots/main/0/data/columns')).toBe(outerId);
    expect(concernedId(page, '/slots/main/0/slots/left~1right/0/data/text')).toBe(innerId);
  });

  test('names the holder for a reference, an entry without a valid id and an entry that is no item', () => {
    expect(concernedId(page, '/slots/main/0/slots/left~1right/1/ref')).toBe(outerId);
    expect(concernedId(page, '/slots/main/1/id')).toBe(pageId);
    expect(concernedId(page, '/slots/main/2/id')).toBe(pageId);
    expect(concernedId(page, '/slots/main/3')).toBe(pageId);
    expect(concernedId(page, '/slots/missing/0')).toBe(pageId);
  });

  test('names nothing for a document without a valid id', () => {
    expect(concernedId({ id: 'abc' }, '/type')).toBeUndefined();
    expect(withIds({}, [{ location: '/id', message: 'id is required' }])).toEqual([{ location: '/id', message: 'id is required' }]);
  });

  test('puts the id first and keeps location and message', () => {
    const [violation] = withIds(page, [{ location: '/slots/main/0/type', message: 'm' }]);
    expect(Object.keys(violation)).toEqual(['id', 'location', 'message']);
    expect(violation).toEqual({ id: outerId, location: '/slots/main/0/type', message: 'm' });
  });
});
