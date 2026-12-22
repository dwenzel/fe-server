# Test isolation

The functional tests share one running server. To keep one test file from seeing the content of another, the server can be reset to an empty state.

## The reset

- The server offers it only when started with `TEST_RESET=true`. It then watches the file `data/reset-server.marker`.
- When the file changes, the server removes all content from its database and rebuilds the routers of the active template set.
- `resetServerState(name)` in `tests/fixtures/reset-helper.js` writes the file, with the name for the server's log, and waits 1.5 seconds for the reset to take effect.

Tests and server need to share the `data/` directory.

`tests/functional/setup.js` resets the server before the first and after the last test of every file. Most files need no reset of their own. Since all files use the same server, they run one after the other (`--runInBand`).

## Content for a test

Create content **after** the reset. A test file that resets in `beforeEach` creates its content there as well; content created in `beforeAll` is gone by then.

```javascript
import { rootPage, aboutPage, teamPage } from '../fixtures/test-pages.js';
import { retryRequest, setupTestPages, cleanupTestPages } from '../fixtures/test-helpers.js';

describe('Pages by path', () => {
  const pages = { rootPage, aboutPage, teamPage };

  beforeAll(() => setupTestPages(API_URL, API_KEY, pages, 'pages-by-path'));
  afterAll(() => cleanupTestPages(API_URL, API_KEY, pages, 'pages-by-path'));

  test('finds a page by its slug', async () => {
    const response = await retryRequest(API_URL, '/about', 'GET', { Accept: 'application/json' });

    expect(response.status).toBe(200);
    expect(response.body).toHaveProperty('slug', 'about');
  });
});
```

| Helper | Task |
|---|---|
| `test-pages.js` | pages with fixed ids that form a small tree |
| `setupTestPages()` | creates such pages, parents first |
| `cleanupTestPages()` | removes them, children first |
| `retryRequest()` | sends a request and repeats it if the connection fails |

## When a test fails only sometimes

- The server's log shows each reset with the name it was given. An unexpected one points to a second test run against the same server.
- A test that expects a certain number of entries depends on content other tests may leave behind. Reset first, or count only the test's own ids.
