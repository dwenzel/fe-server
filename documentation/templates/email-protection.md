# Email protection

Sources publish email addresses as they are. To make it harder for address harvesters to collect them, a set can switch on protection in its manifest:

```json
"emailProtection": { "shift": 1, "at": "(at)", "lastDot": "." }
```

| Key | Default | Meaning |
|---|---|---|
| `shift` | `1` | integer from 1 to 9 by which characters are moved |
| `at` | `@` unchanged | replaces `@` where a link shows the address itself |
| `lastDot` | `.` unchanged | replaces the last dot there |

All keys are optional; `"emailProtection": {}` switches protection on with the defaults.

## What is delivered

Every `mailto:` link in the rendered HTML, including links in rich text, is changed. `<a href="mailto:dev@example.org">dev@example.org</a>` becomes:

```html
<a href="#" data-mailto-token="nbjmup+efwAfybnqmf/psh" data-mailto-vector="1">dev(at)example.org</a>
```

Link texts other than the address stay as they are. Addresses outside of `mailto:` links are not changed, and neither is the JSON delivery.

## The script in the browser

The set brings the script that restores the address on a click. The token is the `mailto:` address with every character in the ranges `+` to `:`, `@` to `Z` and `a` to `z` moved forward by the shift, wrapping within its range; the script moves them back. [`examples/example-set/static/js/example.js`](https://github.com/dwenzel/fe-server/blob/main/examples/example-set/static/js/example.js) contains one. The frontend script of TYPO3 reads the same attributes.

Without such a script, protected links do nothing.
