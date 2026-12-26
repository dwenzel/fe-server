# Content Security Policy

A set can declare a Content Security Policy in its manifest. The server sends it with every HTML document rendered from the set, error pages included, and adds the hashes of the page's inline scripts. Browsers then run the scripts the set wrote and nothing that was injected into a page or loaded from a host the set does not name.

```yaml
contentSecurityPolicy:
  default-src: ["'self'"]
  img-src: ["'self'", "data:", "https:"]
  frame-src: ["https://www.youtube-nocookie.com"]
  object-src: ["'none'"]
  base-uri: ["'self'"]
  form-action: ["'self'"]
  frame-ancestors: ["'self'"]
```

Each key is a directive, each value the list of its sources as the policy writes them: keywords in single quotes (`'self'`, `'none'`), hosts, schemes such as `data:` or `https:`. In YAML, a keyword needs double quotes around the single quotes.

Whether the policy is only reported or enforced, and where reports go, is the operator's choice: `CONTENT_SECURITY_POLICY` and `CSP_REPORT_URI`, see [Security headers](/operators/running#content-security-policy). Without `contentSecurityPolicy` in the manifest, pages carry no policy.

## Inline scripts

The server finds the inline scripts of each rendered page (`<script>` without `src`) and adds the SHA-256 hash of each to `script-src`, for instance `'sha256-/x7W7R75k8Roq0WaVRQX9blP4OufE5xbAdzklGxsgpw='`. When the set declares no `script-src`, it is made from the sources of `default-src` plus the hashes. A declared `script-src-elem` receives the hashes too. Without `script-src` and `default-src`, scripts are not restricted and no hashes are added.

A script that changes with the page, such as a configuration object with page data, is allowed by the hash of its own content on that page. The hashes are computed when a page is rendered and kept with it in the page cache.

- Do not write values of the request, such as a search query, into an inline script: the hash would allow the injected part as well.
- Event handler attributes (`onclick="…"`) and `javascript:` links cannot be allowed by hashes. Use a script file or an inline script that adds the listeners.
- A declared `'unsafe-inline'` in `script-src` has no effect in browsers once hashes are present.
- Style attributes (`style="…"`) need `'unsafe-inline'` in `style-src`.

## Validation

The set is not activated if the policy names an unknown directive, gives a directive no list of non-empty texts, or contains a source with a semicolon, comma or line break; the problem names the directive. `report-uri` and `report-to` are not accepted: reporting is the operator's setting. `sandbox`, `upgrade-insecure-requests`, `block-all-mixed-content` and `trusted-types` may have an empty list. The sources themselves are not checked further.

Known directives: `default-src`, `child-src`, `connect-src`, `fenced-frame-src`, `font-src`, `frame-src`, `img-src`, `manifest-src`, `media-src`, `object-src`, `script-src`, `script-src-attr`, `script-src-elem`, `style-src`, `style-src-attr`, `style-src-elem`, `worker-src`, `base-uri`, `sandbox`, `form-action`, `frame-ancestors`, `upgrade-insecure-requests`, `block-all-mixed-content`, `require-trusted-types-for` and `trusted-types`.

## Introducing a policy

1. Declare the policy from the set's scripts, styles, fonts, images and embeds.
2. Run with the default mode `report-only`: browsers show violations in the console, and send them to `CSP_REPORT_URI` if it is set, without blocking anything.
3. Add the missing sources until pages report no violations, then have the operator set `CONTENT_SECURITY_POLICY=enforce`.

The example set declares a policy its pages pass, see `examples/example-set/template-set.yaml`.
