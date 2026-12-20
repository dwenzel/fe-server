/**
 * Type definition configuration
 */
import path from 'path';
import { setLocation } from './templates.js';

export default {
  // Directory with one JSON file per type definition, part of the template set
  directory: path.join(setLocation, 'types')
};
