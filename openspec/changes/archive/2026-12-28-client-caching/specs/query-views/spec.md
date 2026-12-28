## ADDED Requirements

### Requirement: View cache lifetime
A view in the manifest MAY declare `cache: { maxAge: <seconds> }`, a whole number from 0 to 31536000, as the lifetime of its answers for browsers and other caches. Deploying a set SHALL fail, naming the view, when `cache` is not such an object.

#### Scenario: View with a lifetime
- **WHEN** the manifest declares the view `news` with `cache: { maxAge: 3600 }`
- **THEN** answers of `/views/news` have `Cache-Control: public, max-age=3600`

#### Scenario: Invalid lifetime
- **WHEN** a view declares `cache: { maxAge: "1h" }`
- **THEN** deploying the set fails and names the view and `cache.maxAge`
