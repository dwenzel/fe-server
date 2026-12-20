/**
 * Content storage configuration
 */
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default {
  // SQLite database file of this target; ':memory:' keeps content only while the process runs
  location: process.env.CONTENT_DATABASE || path.join(__dirname, '../../data/content.sqlite')
};
