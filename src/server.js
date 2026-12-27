/**
 * Main Express server setup
 */
import express from 'express';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import logger from './services/logger.js';
import config from './config.js';
import { apiKeyProblem } from './config/api-key.js';
import { authLimitFrom, trustProxyFrom } from './config/auth-limit.js';
import { createAuthFailureLimiter } from './middleware/authFailureLimiter.js';
import { useAuthFailureLimiter } from './middleware/auth.js';
import { backendAccessFrom } from './config/backend-access.js';
import { createListenerGuard, createAddressAllowlist } from './middleware/backendAccess.js';
import { corsFrom } from './config/cors.js';
import { createCors } from './middleware/cors.js';
import { securityHeadersFrom } from './config/security-headers.js';
import { createSecurityHeaders } from './middleware/securityHeaders.js';
import { contentSecurityPolicyFrom } from './config/content-security-policy.js';
import { createContentSecurityPolicy } from './middleware/contentSecurityPolicy.js';
import { timeZoneFrom } from './config/time.js';
import { startFileRedirects, overlapsWith } from './config/file-redirects.js';
import { templateConfigFor, setLocation, bundleLocation, DEFAULT_SET_LOCATION } from './config/templates.js';
import storageConfig from './config/storage.js';
import { prepareTemplateSet, selectStartSet } from './services/templates/template-set.js';
import { WriteLock } from './services/storage/write-lock.js';
import { MemoryPageTreeCache, menuValuePaths } from './services/templates/page-tree-cache.js';
import { ContentStore } from './services/content/content-store.js';
import { SqliteRepository } from './services/storage/sqlite-repository.js';
import { LocalePolicy, LocaleConfigurationError } from './services/content/locales.js';
import { SelectionResolver } from './services/content/selections.js';
import { ContentDelivery } from './services/content/delivery.js';
import PagesMiddleware from './middleware/pages.js';
import ItemsMiddleware from './middleware/items.js';
import { SharedMiddleware } from './middleware/shared.js';
import { BatchMiddleware } from './middleware/batch.js';
import { createErrorHandler } from './middleware/errors.js';
import { SharedData } from './services/content/shared-data.js';
import TemplateRenderer from './services/templates/template-renderer.js';
import { DocumentRenderer } from './services/templates/document-renderer.js';
import { createApiRouter, createPagesRouter } from './routers/index.js';
import { createTemplateSetRouter } from './routers/templateSetRouter.js';
import { createFileRedirectsRouter } from './routers/fileRedirectsRouter.js';
import { pageCacheFrom } from './config/page-cache.js';
import { compressionFrom } from './config/compression.js';
import { createCompression } from './middleware/compression.js';
import { PageCache } from './services/cache/page-cache.js';
import { MemoryCacheBackend } from './services/cache/memory-backend.js';
import { notifyingChanges } from './services/storage/change-notifying-repository.js';
import { recordingReads, recordingPageTreeCache } from './services/cache/recording-reads.js';
import { tagsOfChange } from './services/cache/change-tags.js';
import { createPageCacheMiddleware } from './middleware/pageCache.js';
import { endpointsFrom, ENDPOINT_PREFIX } from './config/endpoints.js';
import { EndpointProxy } from './services/endpoints/endpoint-proxy.js';
import { createEndpointsRouter } from './routers/endpointsRouter.js';
import { createViewsRouter } from './routers/viewsRouter.js';
import { Views } from './services/views/views.js';
import { viewsFrom, ViewsConfigurationError } from './config/views.js';
import { viewKeyOf } from './middleware/pageCache.js';
import { filesFrom } from './config/files.js';
import { createTargetGuard } from './middleware/target.js';
import { FileStore } from './services/files/file-store.js';
import { createFilesBackendRouter, createFilesDeliveryRouter, exceptFileUploads } from './routers/filesRouter.js';
import { searchFrom, describeSearch } from './config/search.js';
import { SearchService } from './services/search/search-service.js';
import { createSearchBackendRouter } from './routers/searchBackendRouter.js';
import { createCacheStatusRouter, cacheFigures } from './routers/cacheStatusRouter.js';
import { createSearchRouter } from './routers/searchRouter.js';
import { resultsDataFor } from './services/search/results-page.js';
import { createShutdown } from './services/shutdown.js';

// The backend API needs a configured key; there is no built-in one
const keyProblem = apiKeyProblem(process.env);
if (keyProblem) {
  logger.error(keyProblem);
  process.exit(1);
}

// Setup directory paths
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dataDir = path.join(__dirname, '../data');
const resetMarkerPath = path.join(dataDir, 'reset-server.marker');

// The reset marker of the functional tests lives in data/; nothing else is written there by default
if (config.testing.reset && !fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

// Create Express app
const app = express();

// No framework banner; security headers on every response unless a proxy sets them
// (SECURITY_HEADERS, FRAME_OPTIONS, HSTS_MAX_AGE; middleware/securityHeaders.js)
app.disable('x-powered-by');
try {
  const securityHeaders = createSecurityHeaders(securityHeadersFrom(process.env));
  if (securityHeaders) {
    app.use(securityHeaders);
  }
} catch (error) {
  logger.error(error.message);
  process.exit(1);
}

// Content Security Policy of HTML documents from the active set's manifest, with the hashes of
// their inline scripts (CONTENT_SECURITY_POLICY, CSP_REPORT_URI; middleware/contentSecurityPolicy.js)
let contentSecurityPolicy;
let cspSettings;
try {
  cspSettings = contentSecurityPolicyFrom(process.env);
  contentSecurityPolicy = createContentSecurityPolicy(cspSettings, () => active?.manifest.contentSecurityPolicy);
  app.use(contentSecurityPolicy.middleware);
  logger.info(`Content Security Policy: ${cspSettings.mode}${cspSettings.reportUri ? `, reports to ${cspSettings.reportUri}` : ''}`);
} catch (error) {
  logger.error(error.message);
  process.exit(1);
}

// Client address behind a reverse proxy (TRUST_PROXY), and the limit on failed authentication at
// the backend API (AUTH_FAILURE_LIMIT failures within AUTH_FAILURE_WINDOW seconds block an address)
try {
  const trustProxy = trustProxyFrom(process.env);
  app.set('trust proxy', trustProxy);
  const authLimit = authLimitFrom(process.env);
  useAuthFailureLimiter(authLimit.limit > 0 ? createAuthFailureLimiter({
    ...authLimit,
    onBlock: (address, seconds) => logger.warn(`Backend API: ${address} blocked for ${seconds} s after ${authLimit.limit} failed authentications`)
  }) : null);
  logger.info(authLimit.limit > 0
    ? `Failed authentication: ${authLimit.limit} within ${authLimit.window} s block an address; trust proxy: ${trustProxy}`
    : `Failed authentication: not limited; trust proxy: ${trustProxy}`);
} catch (error) {
  logger.error(error.message);
  process.exit(1);
}

const PORT = config.server.port;
const HOST = config.server.host;

// The backend API on a port of its own (BACKEND_PORT, BACKEND_HOST), and the client addresses
// that may use it (BACKEND_ALLOWED_ADDRESSES); both optional (middleware/backendAccess.js)
let backendAccess;
try {
  backendAccess = backendAccessFrom(process.env, { port: PORT, host: HOST });
} catch (error) {
  logger.error(error.message);
  process.exit(1);
}
const listenerGuard = createListenerGuard({ backendPort: backendAccess.port, apiVersion: config.api.version });
if (listenerGuard) {
  app.use(listenerGuard);
}
const addressAllowlist = createAddressAllowlist(backendAccess.allowed);
if (addressAllowlist) {
  app.use(`/api/${config.api.version}/backend`, addressAllowlist);
  logger.info(`Backend API only from: ${backendAccess.allowedEntries.join(', ')}`);
}

// Response compression (COMPRESSION=on|off, COMPRESSION_THRESHOLD bytes, COMPRESSION_LEVEL gzip 1-9)
let compressionSettings;
try {
  compressionSettings = compressionFrom(process.env);
  logger.info(compressionSettings.enabled
    ? `Compression: brotli or gzip (level ${compressionSettings.level}) from ${compressionSettings.threshold} bytes`
    : 'Compression: off');
} catch (error) {
  logger.error(error.message);
  process.exit(1);
}

// Apply global middleware
const compress = createCompression(compressionSettings);
if (compress) {
  app.use(compress);
}
// Cross-origin reads of public content; never for the backend API (CORS_ORIGINS, middleware/cors.js)
let corsSettings;
try {
  corsSettings = corsFrom(process.env);
} catch (error) {
  logger.error(error.message);
  process.exit(1);
}
const crossOrigin = createCors(corsSettings, config.api.version);
if (crossOrigin) {
  app.use(crossOrigin);
}
// JSON bodies are parsed for the API, except the content of an uploaded file, which the files
// router reads as it is, whatever its media type
app.use(exceptFileUploads(express.json({ limit: config.server.bodyLimit }), `/api/${config.api.version}/backend/files`));

// Get API version from config
const apiVersion = config.api.version;

// The most entries a view answers (VIEW_MAX_ITEMS); read before the set, whose views it limits
let viewSettings;
try {
  viewSettings = viewsFrom(process.env);
  logger.info(`Views answer at most ${viewSettings.maxItems} entries`);
} catch (error) {
  logger.error(error instanceof ViewsConfigurationError ? error.message : `VIEW_MAX_ITEMS: ${error}`);
  process.exit(1);
}

// Choose the template set: the configured one, or the default set if that is not valid
let startSet;
try {
  startSet = selectStartSet(setLocation, DEFAULT_SET_LOCATION, logger, bundleLocation);
} catch (error) {
  logger.error(`No template set to start with: ${error.message}`);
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

// The time zone date-times are shown in (TIME_ZONE=Europe/Berlin); default UTC
try {
  logger.info(`Time zone: ${timeZoneFrom(process.env.TIME_ZONE)}`);
} catch (error) {
  logger.error(`TIME_ZONE: ${error.message}`);
  process.exit(1);
}

// The page cache (PAGE_CACHE=memory|off, PAGE_CACHE_LIFETIME seconds, PAGE_CACHE_MAX_SIZE megabytes)
let pageCacheSettings;
try {
  pageCacheSettings = pageCacheFrom(process.env);
  logger.info(pageCacheSettings.backend === 'off'
    ? 'Page cache: off'
    : `Page cache: ${pageCacheSettings.backend}, lifetime ${pageCacheSettings.lifetime} s, at most ${pageCacheSettings.maxSize / 1024 / 1024} MB`);
} catch (error) {
  logger.error(error.message);
  process.exit(1);
}

// Full text search (SEARCH_ENGINE=off|solr|sqlite and the settings in config/search.js)
let searchSettings;
try {
  searchSettings = searchFrom(process.env);
  logger.info(describeSearch(searchSettings));
} catch (error) {
  logger.error(error.message);
  process.exit(1);
}

// Endpoints of other systems served under /endpoints/<name> (ENDPOINTS=jobs=https://cms.example.org/?type=100)
let endpointProxy = null;
try {
  const endpointSettings = endpointsFrom(process.env);
  if (endpointSettings.endpoints.size) {
    endpointProxy = new EndpointProxy(endpointSettings, { backend: new MemoryCacheBackend(pageCacheSettings.maxSize), logger });
    endpointSettings.endpoints.forEach((address, name) => logger.info(`Endpoint ${ENDPOINT_PREFIX}${name} -> ${address}`));
  }
} catch (error) {
  logger.error(error.message);
  process.exit(1);
}

// Managed files: uploaded by sources, delivered under /files/<digest>/<name>
let fileSettings;
try {
  fileSettings = filesFrom(process.env, storageConfig.location);
} catch (error) {
  logger.error(error.message);
  process.exit(1);
}

// Provisional redirects of file paths to a file host (FILE_REDIRECTS=/fileadmin/=https://cms.example.org),
// until the server manages files itself
let fileRedirects;
try {
  fileRedirects = startFileRedirects(process.env.FILE_REDIRECTS, startSet.set.manifest.publicPath);
  fileRedirects.forEach(({ prefix, base }) => logger.info(`File redirects (provisional): ${prefix} -> ${base}`));
} catch (error) {
  logger.error(`FILE_REDIRECTS: ${error.message}`);
  process.exit(1);
}

// Rendered pages kept between requests, with what they read; a content write removes the pages
// that depend on it, a set activation all of them
const pageCache = pageCacheSettings.backend === 'off'
  ? null
  : new PageCache(new MemoryCacheBackend(pageCacheSettings.maxSize), { lifetime: pageCacheSettings.lifetime, logger });

// The full text search, created once the content database is open; until then no write happens
let search = null;

// What the menus of the active set show of a page besides its navigation (see makeActive)
let activeMenuValuePaths = [];

// Open the content database of this target. Every content write removes the cached pages that
// depend on it and is passed to the search, which queues the documents it may have changed. Reads
// made while a page is rendered are recorded for the page cache.
let repository;
try {
  if (storageConfig.location !== ':memory:') {
    fs.mkdirSync(path.dirname(storageConfig.location), { recursive: true });
  }
  repository = recordingReads(notifyingChanges(new SqliteRepository({ location: storageConfig.location }), async change => {
    await pageCache?.invalidate(tagsOfChange(change, { valuePaths: activeMenuValuePaths }), change.method);
    await search?.changed(change);
  }));
  logger.info(`Content database: ${storageConfig.location}`);
} catch (error) {
  logger.error(`Failed to open the content database ${storageConfig.location}: ${error.message}`);
  process.exit(1);
}

// The store of managed files, in the content database and the files directory; files no content
// refers to are removed after their retention, at start and then once a day
const fileStore = new FileStore({ db: repository.db, ...fileSettings });
logger.info(`Files: ${fileSettings.directory}, at most ${fileSettings.maxSize / 1024 / 1024} MB each, kept ${fileSettings.retention / 86400000} days without references`);
const sweepFiles = () => fileStore.sweep()
  .then(removed => removed.length && logger.info(`Files removed without references: ${removed.length}`))
  .catch(error => logger.error(`Removing files without references failed: ${error.message}`));
sweepFiles();
setInterval(sweepFiles, 24 * 60 * 60 * 1000).unref();

search = new SearchService({ settings: searchSettings, repository, db: repository.db, files: fileStore, logger });

// Writes stay serialised across template sets
const writeLock = new WriteLock();
// One page tree for the menus, kept across set activations: a write completing through the
// middleware of a replaced set still invalidates it. What menus read of it is recorded.
const pageTreeCache = recordingPageTreeCache(new MemoryPageTreeCache(repository));

/**
 * Builds everything that depends on a template set: types, content store, middleware, renderer
 * and routers. The result is replaced as a whole when another set is activated.
 */
function buildActive(prepared) {
  const { set, types } = prepared;
  overlapsWith(fileRedirects, [set.manifest.publicPath]).forEach(({ prefix, path: publicPath }) =>
    logger.warn(`File redirects: the prefix ${prefix} overlaps the public path ${publicPath} of the set ${set.manifest.name}; the set's files are served first`));
  const contentStore = new ContentStore(types, repository, { writeLock, files: fileStore });
  const pagesMiddleware = new PagesMiddleware(logger, contentStore, localePolicy, pageTreeCache);
  const itemsMiddleware = new ItemsMiddleware(logger, contentStore);
  const sharedData = new SharedData(repository, set.manifest.shared, localePolicy, fileStore);
  // The templates of the lists and error pages lie below templates/<language>/
  // of the set, or of the bundle it is assembled with
  const engineRoot = [set.location, set.bundle].filter(Boolean)
    .find(directory => fs.existsSync(path.join(directory, 'templates', set.manifest.language))) || set.location;
  const templateRenderer = new TemplateRenderer(templateConfigFor(engineRoot, set.manifest.language), logger);
  // Pages and items rendered by type; Handlebars sets only, others render as before
  const documents = set.manifest.language === 'handlebars' ? new DocumentRenderer(prepared) : null;
  const selectionResolver = new SelectionResolver(types, contentStore, pagesMiddleware);
  const delivery = new ContentDelivery(types, contentStore, selectionResolver);
  logger.info(`Template set ${set.manifest.name} ${set.manifest.version} from ${set.location}: ${types.list().length} type definitions`);
  return {
    prepared,
    manifest: set.manifest,
    // What menus show of a page besides its navigation; a change of these counts as navigation
    menuValuePaths: documents ? menuValuePaths(documents.menuDeclarations) : [],
    staticRouter: createStaticRouter(set),
    contentStore,
    apiRouter: createApiRouter(pagesMiddleware, itemsMiddleware, types, selectionResolver, set.manifest, new SharedMiddleware(logger, sharedData),
      new BatchMiddleware(logger, pagesMiddleware, itemsMiddleware)),
    pagesRouter: createPagesRouter(pagesMiddleware, itemsMiddleware, templateRenderer, delivery, types, documents, sharedData, pageTreeCache,
      (page, query) => resultsDataFor({ search, section: set.manifest.search, page, query, logger })),
    viewsRouter: createViewsRouter(new Views(set.manifest.views, { resolver: selectionResolver, types, repository, maxItems: viewSettings.maxItems, localePolicy }), logger),
    pagesMiddleware
  };
}

/** Makes a built set the active one, and lets the search follow its search section. */
function makeActive(candidate) {
  active = candidate;
  activeMenuValuePaths = candidate.menuValuePaths;
  search.activate(candidate.manifest.search, candidate.pagesMiddleware);
}

/**
 * Serves the static files of a set under its public path. Below that path no page is resolved:
 * a file the set does not contain answers with 404.
 */
function createStaticRouter(set) {
  const router = express.Router();
  const publicPath = set.manifest.publicPath.replace(/\/+$/, '');
  router.use(publicPath,
    ...set.staticDirectories.map(directory => express.static(directory, { index: false, redirect: false, dotfiles: 'ignore', fallthrough: true })),
    (req, res) => res.status(404).type('text').send('Not found'));
  return router;
}

// The active set. A request is handed to the routers of the set active when it arrives, and
// activation replaces the set in one assignment, so a response never mixes two sets.
let active;
makeActive(buildActive(startSet));

/**
 * Lists the stored pages and items that are not valid against the types of a set. They stay as
 * they are; the list tells the source what to publish again.
 */
async function reportCompatibility(candidate) {
  const incompatible = await candidate.contentStore.compatibilityReport();
  if (incompatible.length) {
    logger.warn(`Template set ${candidate.manifest.name} ${candidate.manifest.version}: ${incompatible.length} stored pages and items are not valid against its type definitions`);
    incompatible.forEach(entry => logger.warn(`  ${entry.kind} ${entry.id} (${entry.type}): ${entry.violations.map(v => `${v.location} ${v.message}`).join('; ')}`));
  }
  return incompatible;
}
reportCompatibility(active).catch(error => logger.error(`Compatibility report failed: ${error.message}`));

/** Reads, validates and activates the configured set; the active set stays if it is not valid. */
async function activateConfiguredSet() {
  const prepared = prepareTemplateSet({ location: setLocation, bundle: bundleLocation });
  if (!prepared.set) {
    logger.warn(`Template set ${setLocation} not activated: ${prepared.problems.join('; ')}`);
    return { problems: prepared.problems };
  }
  const candidate = buildActive(prepared);
  makeActive(candidate);
  await pageCache?.clear('template set');
  return { manifest: candidate.manifest, incompatible: await reportCompatibility(candidate) };
}

logger.info(`Mounting API router at /api/${apiVersion} and pages router at /`);
app.use(`/api/${apiVersion}/backend/template-set`, createTemplateSetRouter(activateConfiguredSet));
app.use(`/api/${apiVersion}/backend/files`, createTargetGuard(config.server.target), createFilesBackendRouter(fileStore));
app.use(`/api/${apiVersion}/backend/search`, createTargetGuard(config.server.target), createSearchBackendRouter(search));
app.use(`/api/${apiVersion}/backend/cache`, createTargetGuard(config.server.target), createCacheStatusRouter({
  pageCache: async () => (pageCache ? cacheFigures(pageCacheSettings.backend, await pageCache.status(), pageCacheSettings.lifetime) : null),
  endpointCache: async () => (endpointProxy ? cacheFigures('memory', await endpointProxy.status()) : null)
}));
app.use((req, res, next) => active.staticRouter(req, res, next));
app.use(createFileRedirectsRouter(fileRedirects));
app.use(createEndpointsRouter(endpointProxy));
app.use(createFilesDeliveryRouter(fileStore, cspSettings));
app.use(`/api/${apiVersion}/search`, createSearchRouter(search, logger));
app.use(`/api/${apiVersion}`, (req, res, next) => active.apiRouter(req, res, next));
// Views of the set: JSON answers kept per normalised query string, outside /api
app.use('/views', createPageCacheMiddleware(pageCache, logger, compressionSettings, null, { keyOf: viewKeyOf }), (req, res, next) => active.viewsRouter(req, res, next));
app.use('/', createPageCacheMiddleware(pageCache, logger, compressionSettings, contentSecurityPolicy), (req, res, next) => active.pagesRouter(req, res, next));

// Watch for reset marker file changes; only for the functional tests (TEST_RESET=true)
let resetWatcher = null;
if (config.testing.reset) {
  logger.info('Test reset enabled: the reset marker clears all content');
  try {
    // Create an empty marker file if it doesn't exist
    if (!fs.existsSync(resetMarkerPath)) {
      fs.writeFileSync(resetMarkerPath, '');
    }

    // Watch the marker file for changes
    resetWatcher = fs.watch(resetMarkerPath, async (eventType) => {
      if (eventType === 'change') {
        logger.info('Reset marker changed, reinitializing server state');

        // Get the reset marker content - might indicate which test is running
        const markerContent = fs.readFileSync(resetMarkerPath, 'utf-8');
        logger.info(`Reset requested by: ${markerContent}`);

        // Remove all content from the database, then rebuild the active set's middleware
        try {
          await repository.clear();
        } catch (error) {
          logger.error(`Failed to clear the content database: ${error.message}`, error);
        }
        pageTreeCache.invalidate();
        makeActive(buildActive(active.prepared));
      }
    });
  } catch (error) {
    logger.error(`Failed to set up file watcher: ${error.message}`, error);
  }
}

// Error handling: client errors before a route (such as 413) keep their status, others are 500
app.use(createErrorHandler(logger));

// Start server
const server = app.listen(PORT, HOST, () => {
  logger.info(`Server running on ${HOST}:${PORT}`);
  search.start().catch(error => logger.error(`Search: the worker did not start: ${error.message}`));
});

// The backend API's own port, if configured; the same app, told apart by the listener guard
let backendServer = null;
if (backendAccess.port !== null) {
  backendServer = http.createServer(app);
  backendServer.on('error', (error) => {
    logger.error(`BACKEND_PORT: cannot listen on ${backendAccess.host}:${backendAccess.port}: ${error.message}`);
    process.exit(1);
  });
  backendServer.listen(backendAccess.port, backendAccess.host, () => {
    logger.info(`Backend API on ${backendAccess.host}:${backendAccess.port} only`);
  });
}

// Stop on SIGTERM and SIGINT: requests in flight finish, then the storage is closed (services/shutdown.js)
const shutdown = createShutdown({
  servers: [server, backendServer],
  before: [
    () => resetWatcher?.close(),
    () => search.stop()
  ],
  after: [() => repository.close()],
  logger
});
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

export default server;
