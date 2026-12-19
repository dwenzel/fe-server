/**
 * Type definition configuration
 */
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default {
  // Directory with one JSON file per type definition
  directory: process.env.TYPES_DIR || path.join(__dirname, '../../templates/types')
};
