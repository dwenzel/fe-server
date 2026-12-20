/**
 * Main Express server setup
 */
import express from 'express';
import cors from 'cors';
import bodyParser from 'body-parser';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import logger from './services/logger.js';
import config from './config.js';
import templateConfig from './config/templates.js';
import typesConfig from './config/types.js';
import storageConfig from './config/storage.js';
import { TypeRegistry, TypeDefinitionError } from './services/types/type-registry.js';
import { ContentStore } from './services/content/content-store.js';
import { SqliteRepository } from './services/storage/sqlite-repository.js';
import { LocalePolicy, LocaleConfigurationError } from './services/content/locales.js';
import { SelectionResolver } from './services/content/selections.js';
import { ContentDelivery } from './services/content/delivery.js';
import PagesMiddleware from './middleware/pages.js';
import ItemsMiddleware from './middleware/items.js';
import TemplateRenderer from './services/templates/template-renderer.js';
import { createApiRouter, createPagesRouter } from './routers/index.js';

// Setup directory paths
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dataDir = path.join(__dirname, '../data');
const resetMarkerPath = path.join(dataDir, 'reset-server.marker');

// Create a data directory if it doesn't exist
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

// Create Express app
const app = express();
const PORT = config.server.port;
const HOST = config.server.host;

// Apply global middleware
app.use(cors());
app.use(bodyParser.json());

// Get API version from config
const apiVersion = config.api.version;

// Load the type definitions; the server does not start with an invalid set
let typeRegistry;
try {
  typeRegistry = TypeRegistry.fromDirectory(typesConfig.directory);
  logger.info(`Loaded ${typeRegistry.list().length} type definitions from ${typesConfig.directory}`);
} catch (error) {
  if (error instanceof TypeDefinitionError) {
    error.problems.forEach(problem => logger.error(`Type definition ${problem.definition}: ${problem.message}`));
  } else {
    logger.error(`Failed to load type definitions: ${error.message}`, error);
  }
  process.exit(1);
}

// The locales of this site (LOCALES=de-DE,en-US); without them every well-formed locale is accepted
let localePolicy;
try {
  localePolicy = LocalePolicy.fromList(process.env.LOCALES);
  logger.info(localePolicy.allowed.length ? `Locales of this site: ${localePolicy.allowed.join(', ')}` : 'No locales configured; every well-formed locale is accepted');
} catch (error) {
  logger.error(`LOCALES: ${error instanceof LocaleConfigurationError ? error.message : error}`);
  process.exit(1);
}

// Open the content database of this target
let repository;
try {
  if (storageConfig.location !== ':memory:') {
    fs.mkdirSync(path.dirname(storageConfig.location), { recursive: true });
  }
  repository = new SqliteRepository({ location: storageConfig.location });
  logger.info(`Content database: ${storageConfig.location}`);
} catch (error) {
  logger.error(`Failed to open the content database ${storageConfig.location}: ${error.message}`);
  process.exit(1);
}

// Create API middleware instances
const contentStore = new ContentStore(typeRegistry, repository);
let pagesMiddleware = new PagesMiddleware(logger, contentStore, localePolicy);
let itemsMiddleware = new ItemsMiddleware(logger, contentStore);

// Create template renderer
let templateRenderer = new TemplateRenderer(templateConfig, logger);
templateRenderer.ensureTemplateDirs();

// Create routers
let apiRouter;
let pagesRouter;

// Function to create/recreate routers with current middleware instances
function setupRouters() {
  // Create our routers
  const selectionResolver = new SelectionResolver(typeRegistry, contentStore, pagesMiddleware);
  apiRouter = createApiRouter(pagesMiddleware, itemsMiddleware, typeRegistry, selectionResolver);
  const delivery = new ContentDelivery(typeRegistry, contentStore, selectionResolver);
  pagesRouter = createPagesRouter(pagesMiddleware, itemsMiddleware, templateRenderer, delivery, typeRegistry);
  logger.info('Routers have been initialized');
}

setupRouters();

// The routers are mounted once and hand each request to the current ones, so that a reset can
// replace them. Order matters: the API router comes first, then the pages router at the root
// for slug-based routing.
logger.info(`Mounting API router at /api/${apiVersion} and pages router at /`);
app.use(`/api/${apiVersion}`, (req, res, next) => apiRouter(req, res, next));
app.use('/', (req, res, next) => pagesRouter(req, res, next));

// Watch for reset marker file changes; only for the functional tests (TEST_RESET=true)
if (config.testing.reset) {
  logger.info('Test reset enabled: the reset marker clears all content');
  try {
    // Create an empty marker file if it doesn't exist
    if (!fs.existsSync(resetMarkerPath)) {
      fs.writeFileSync(resetMarkerPath, '');
    }

    // Watch the marker file for changes
    fs.watch(resetMarkerPath, async (eventType) => {
      if (eventType === 'change') {
        logger.info('Reset marker changed, reinitializing server state');

        // Get the reset marker content - might indicate which test is running
        const markerContent = fs.readFileSync(resetMarkerPath, 'utf-8');
        logger.info(`Reset requested by: ${markerContent}`);

        // Remove all content from the database, then recreate middleware instances
        try {
          await repository.clear();
        } catch (error) {
          logger.error(`Failed to clear the content database: ${error.message}`, error);
        }
        pagesMiddleware = new PagesMiddleware(logger, contentStore, localePolicy);
        itemsMiddleware = new ItemsMiddleware(logger, contentStore);
        templateRenderer = new TemplateRenderer(templateConfig, logger);

        // Reconfigure routers
        setupRouters();
      }
    });
  } catch (error) {
    logger.error(`Failed to set up file watcher: ${error.message}`, error);
  }
}

// The routers are now created and mounted in the setupRouters() function

// Error handling middleware
app.use((err, req, res) => {
  logger.error(`Unhandled error: ${err.stack}`);
  res.status(500).json({ error: 'Internal server error' });
});

// Start server
const server = app.listen(PORT, HOST, () => {
  logger.info(`Server running on ${HOST}:${PORT}`);
});

// Graceful shutdown
process.on('SIGTERM', () => {
  logger.info('SIGTERM signal received: closing HTTP server');
  server.close(() => {
    logger.info('HTTP server closed');
    repository.close();
  });
});

export default server;
