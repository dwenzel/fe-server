# Test Fixtures

This directory contains JSON fixtures used for testing the API endpoints.

## Files

### pages.json
Contains sample page objects with the following structure:
- `id`: UUID for the page
- `name`: Display name of the page
- `slug`: (Optional) URL path segment for the page
- `attributes`: Object containing page attributes
- `metadata`: SEO and page metadata
- `parent`: (Optional) Parent page UUID

### items.json
Contains sample independent items with the following structure:
- `id`: UUID for the item
- `type`: Name of an item type definition in the example set, `examples/example-set/types/`
- `name`: Label of the item
- `data`: Content of the item, valid against the schema of its type

Items are placed on pages through the page's `slots`, either embedded or as a reference `{ "ref": id }`.

## Usage

These fixtures can be used in tests to verify API functionality without needing to create new test data for each test run.

Example usage in a test file:
```javascript
const pages = require('../fixtures/pages.json');
const items = require('../fixtures/items.json');

describe('API Tests', () => {
  it('should return a valid page', async () => {
    // Use the first page from the fixtures
    const testPage = pages[0];
    // Test code...
  });
});
```