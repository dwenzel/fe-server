/**
 * Template rendering configuration
 */
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/** The default template set shipped with the server. */
export const DEFAULT_SET_LOCATION = path.join(__dirname, '../../templates');

/** Location of the template set; a project configures its own set here. */
export const setLocation = path.resolve(process.env.TEMPLATE_SET || DEFAULT_SET_LOCATION);
const baseTemplateDir = path.join(setLocation, 'templates');

export default {
  // Default template engine to use when not specified
  defaultEngine: 'handlebars',

  // Enabled template engines
  enabledEngines: ['handlebars', 'pug', 'mustache'],

  // Template directory paths for each engine
  templatePaths: {
    handlebars: path.join(baseTemplateDir, 'handlebars'),
    pug: path.join(baseTemplateDir, 'pug'),
    mustache: path.join(baseTemplateDir, 'mustache')
  },

  // Engine-specific options
  engineOptions: {
    handlebars: {
      cache: true,
      helpers: {
        // Example helpers
        uppercase: (str) => str.toUpperCase(),
        lowercase: (str) => str.toLowerCase(),
        json: (obj) => JSON.stringify(obj, null, 2),
        // Comparison helpers
        lt: (a, b) => a < b,
        gt: (a, b) => a > b,
        eq: (a, b) => a === b,
        // String helpers
        truncate: (str, len) => (typeof str === 'string' ? (str.length > len ? str.substring(0, len) : str) : '')
      }
    },
    pug: {
      pretty: process.env.NODE_ENV !== 'production',
      cache: true
    },
    mustache: {
      cache: true
    }
  },

  // Templates used until templates are selected by type definition
  defaultTemplates: {
    page: { default: 'pages/page' },
    item: { default: 'items/item' },
    error: { default: 'errors/error' }
  },

  // Templates of the lists of pages and items
  listTemplates: {
    page: 'pages/page-list',
    item: 'items/item-list'
  }
};
