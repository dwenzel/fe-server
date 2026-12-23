/**
 * Unit tests for the repository that reports content writes
 */
import { describe, test, expect, jest } from '@jest/globals';
import { v4 as uuidv4 } from 'uuid';
import { notifyingChanges, WRITE_METHODS } from '../../../../src/services/storage/change-notifying-repository.js';
import { MemoryRepository } from '../../../../src/services/storage/memory-repository.js';

const emptyPlan = null;

describe('Repository reporting content writes', () => {
  test('each write method reports once after it succeeded', async () => {
    const onChange = jest.fn();
    const repository = notifyingChanges(new MemoryRepository(), onChange);
    const page = { id: uuidv4() };

    await repository.replacePage(page, emptyPlan);
    await repository.putShared('footer', null, { text: 'x' });
    await repository.removeShared('footer', null);
    await repository.removePage(page.id);
    await repository.clear();

    expect(onChange).toHaveBeenCalledTimes(5);
  });

  test('passes the write method and its arguments; page writes carry the page as stored before', async () => {
    const changes = [];
    const repository = notifyingChanges(new MemoryRepository(), change => changes.push(change));
    const id = uuidv4();
    const item = { item: { id: uuidv4(), type: 'news', data: {} }, slots: {}, embedded: [] };

    await repository.replacePage({ id, slug: 'first' }, emptyPlan);
    await repository.replacePage({ id, slug: 'second' }, emptyPlan);
    await repository.replaceIndependentItem(item);
    await repository.removeIndependentItem(item.item.id);
    await repository.putShared('footer', 'de-DE', { text: 'x' });
    await repository.removePage(id);
    await repository.clear();

    expect(changes.map(change => change.method)).toEqual([
      'replacePage', 'replacePage', 'replaceIndependentItem', 'removeIndependentItem', 'putShared', 'removePage', 'clear'
    ]);
    expect(changes[0]).toEqual({ method: 'replacePage', args: [{ id, slug: 'first' }, emptyPlan], before: null });
    expect(changes[1].before).toEqual(expect.objectContaining({ id, slug: 'first' }));
    expect(changes[2]).toEqual({ method: 'replaceIndependentItem', args: [item], before: null });
    expect(changes[3]).toEqual({ method: 'removeIndependentItem', args: [item.item.id], before: expect.objectContaining({ id: item.item.id, type: 'news' }) });
    expect(changes[4].args).toEqual(['footer', 'de-DE', { text: 'x' }]);
    expect(changes[5]).toEqual({ method: 'removePage', args: [id], before: expect.objectContaining({ id, slug: 'second' }) });
    expect(changes[6]).toEqual({ method: 'clear', args: [] });
  });

  test('an item write carries the item as stored before, so that a changed type is known', async () => {
    const changes = [];
    const repository = notifyingChanges(new MemoryRepository(), change => changes.push(change));
    const id = uuidv4();
    await repository.replaceIndependentItem({ item: { id, type: 'news', data: {} }, slots: {}, embedded: [] });
    await repository.replaceIndependentItem({ item: { id, type: 'event', data: {} }, slots: {}, embedded: [] });

    expect(changes[1].before).toEqual(expect.objectContaining({ id, type: 'news' }));
    expect(changes[1].args[0].item.type).toBe('event');
  });

  test('covers the item writes too', () => {
    expect(WRITE_METHODS).toEqual(expect.arrayContaining(['replaceIndependentItem', 'removeIndependentItem']));
  });

  test('a failed write does not report, and its error reaches the caller', async () => {
    const onChange = jest.fn();
    const failing = { async replacePage() { throw new Error('disk full'); } };
    const repository = notifyingChanges(failing, onChange);

    await expect(repository.replacePage({ id: uuidv4() }, emptyPlan)).rejects.toThrow('disk full');
    expect(onChange).not.toHaveBeenCalled();
  });

  test('reads do not report and return what the repository returns', async () => {
    const onChange = jest.fn();
    const inner = new MemoryRepository();
    const page = { id: uuidv4(), slug: 'about' };
    await inner.replacePage(page, emptyPlan);
    const repository = notifyingChanges(inner, onChange);

    expect(await repository.getPage(page.id)).toEqual(expect.objectContaining({ id: page.id }));
    expect((await repository.listPages()).length).toBe(1);
    expect(onChange).not.toHaveBeenCalled();
  });

  test('waits for onChange before the write returns', async () => {
    const order = [];
    const repository = notifyingChanges(new MemoryRepository(), async () => {
      await new Promise(resolve => setTimeout(resolve, 5));
      order.push('cleared');
    });

    await repository.clear();
    order.push('returned');

    expect(order).toEqual(['cleared', 'returned']);
  });
});
