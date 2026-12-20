/**
 * The shared repository tests, run against the repository held in memory.
 */
import { MemoryRepository } from '../../../../src/services/storage/memory-repository.js';
import { describeRepository } from './repository-contract.js';

describeRepository('MemoryRepository', () => new MemoryRepository());
