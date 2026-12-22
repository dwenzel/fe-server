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
