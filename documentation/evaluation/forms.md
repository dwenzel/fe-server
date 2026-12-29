# Research: forms

Status: December 2026. This page collects what we found about forms for a site delivered by Fortlet. It is research, not a decision. Prices and features of services change; each fact links to the page it comes from, as read on 2026-12-29.

## The question

Fortlet delivers pages from data the CMS publishes. It accepts content only from the CMS and keeps no data about visitors. A contact form breaks that pattern: a visitor sends data, which has to be checked, protected against spam and abuse, and delivered to someone, often by mail and sometimes only after the visitor confirms their address.

Where should that happen?

## What the trial site needs

The site of the [proof of concept](/evaluation/) has two kinds of forms.

**Contact forms of the CMS** (seven elements on five pages, five form definitions):

- Fields: text, text area, email, phone, number, checkboxes, selects, radio buttons, and a checkbox that links to the privacy notice. No file uploads.
- After sending: a mail to an editorial address, in some forms a copy to the visitor, and a thank-you message.
- Double opt-in in two forms. The CMS keeps the submission, mails the visitor a confirmation link, valid for 24 hours, and sends the real mails only after the visitor confirms.
- One form uses Friendly Captcha.
- The CMS signs each form it renders (a hash over its fields and state), so a form rendered elsewhere cannot post to it unchanged.

**Newsletter sign-ups** (sixteen elements on twelve pages): the template loads the script of an external newsletter service, and the visitor's browser sends the sign-up straight to that service. Neither the CMS nor Fortlet sees it. These forms already work the way this page recommends. For Fortlet they only need the mapping and the service's addresses in the [Content Security Policy](/templates/content-security-policy).

## The boundaries of the concept

Any solution should keep what the concept promises:

1. **The CMS is not on the visitor's path.** It can sit in an internal network and be down without the site noticing.
2. **The server keeps published content, not visitor data.** Its only database is the published site, which can always be published again from the CMS.
3. **Pure data is published.** Forms are published as data (fields, labels, rules) and rendered by the set's templates.
4. **A small public surface.** The public server accepts writes only from the CMS, with a key.

## Options

### A. An external form service

The set renders the form from published data, and the form posts to a service that checks it, filters spam, stores it and delivers it. Fortlet stays as it is. Only the set's [Content Security Policy](/templates/content-security-policy) has to allow the service: `form-action` for a plain form, and `connect-src`, `script-src` or `frame-src` for a captcha, a script or an embed.

This keeps all four promises: no CMS, no visitor data and no new public write path in Fortlet. The cost moves to a contract with the service: hosting location, a data processing agreement, and the price.

There are two kinds of services.

**Form backends.** The site's own HTML form posts to an address of the service. The template keeps full control of the markup.

| Service | Data location | DPA | Spam protection | Delivery and retention | Small site |
|---|---|---|---|---|---|
| Formspark | EEA (Ireland, Germany) ([DPA](https://formspark.io/legal/dpa/)) | Art. 28 DPA in the terms | honeypot, Botpoison, hCaptcha, reCAPTCHA, Turnstile ([pricing](https://formspark.io/pricing/)) | webhooks on all plans; autoresponder paid; kept "forever" | 250 free; $25 once for 50,000 |
| Forminit (formerly Getform) | EU, AWS Ireland, all plans ([pricing](https://forminit.com/pricing/)) | included; signed copy on request | honeypot, Turnstile, reCAPTCHA v3, hCaptcha | signed webhooks; autoresponder from Pro; auto-delete after 30/90/365 days from Pro | 250/month free; Pro about $16–19/month (the page shows both) |
| Formcarry | Frankfurt; mail through AWS SES and spam filtering in the US ([DPA](https://formcarry.com/legal/data-processing-agreement)) | DPA with standard contractual clauses | spam filter (Akismet); captcha not confirmed | kept indefinitely; webhooks by API ([pricing](https://formcarry.com/pricing)) | 50/month free; $5/month for 500 |
| Basin | US, Canada and EU; region not selectable ([GDPR](https://usebasin.com/gdpr)) | part of the terms | reCAPTCHA, hCaptcha, Turnstile ([docs](https://docs.usebasin.com/spam-protection/comparison/)) | webhooks from Growth; kept 30 days (free) or 365 days ([pricing](https://usebasin.com/pricing)) | 50/month free; $12.50/month |
| Formspree | US infrastructure ([privacy](https://formspree.io/legal/privacy-policy/)) | not found | reCAPTCHA; hCaptcha; honeypot on Business ([plans](https://formspree.io/plans)) | webhooks from Professional; 30 days (free) | 50/month free; $10–15/month |

Not checked: FormSubmit (site unreachable). Web3Forms does not say where data is kept.

**Form builders.** The form is built in the service and embedded by script or frame. Less work in the set, but the markup and styles come from the service.

| Service | Data location | Notes |
|---|---|---|
| Tally | Google Cloud Belgium; notification mails through SendGrid (US), bot protection by Cloudflare ([GDPR](https://tally.so/help/gdpr)) | unlimited free forms; Pro $29/month ([plans](https://tally.so/help/plans-and-pricing)) |
| Jotform | EU servers in Frankfurt on request ([help](https://www.jotform.com/help/871-How-to-Store-Your-Data-on-EU-Servers/)) | DPA exists ([DPA](https://www.jotform.com/dpa/)) |
| Typeform | US by default; EU data centre appears to be an Enterprise feature ([help](https://help.typeform.com/hc/en-us/articles/360029617191)) | DPA exists ([DPA](https://www.typeform.com/dpa)) |
| formcycle | data centre in Germany, or on premises ([FAQ](https://www.formcycle.eu/en/faq-dsgvo)) | AVV template; cloud from €59/month, on premises from €4,500 |
| Formcentric | "hosted in Germany", headless server, double opt-in named ([site](https://www.formcentric.com/en/)) | prices not listed |

**Self-hosted, open source.** Run next to Fortlet by the operator, with data where the operator wants it:

- [OpnForm](https://github.com/OpnForm/opnform) (AGPL-3.0 with proprietary enterprise parts): a form builder with an API; captcha with reCAPTCHA or hCaptcha ([help](https://help.opnform.com/en/article/how-to-enable-captcha-and-recaptcha-in-opnform-cxgkw9/)). The community edition is limited to two users ([pricing](https://opnform.com/pricing)).
- [Form.io](https://form.io/pricing) (open core): JSON-schema forms with a headless API on Node.js and MongoDB, and webhook actions.

Self-hosting keeps the data in house, but it is another service to run and secure, with a public write path of its own.

**What the services do not cover.** None of the form backends checked offers double opt-in. None supports Friendly Captcha either: they offer reCAPTCHA, hCaptcha or Turnstile ([Friendly Captcha integrations](https://friendlycaptcha.com/integrations/)). Friendly Captcha is verified on a server with a secret key ([verification](https://developer.friendlycaptcha.com/docs/v2/getting-started/verify)), so whoever receives the form must support it. Its EU endpoint, hosted in Germany, is only on the Advanced and Enterprise plans ([EU endpoint](https://developer.friendlycaptcha.com/docs/v2/guides/eu-endpoint)). For its widget, version 2 needs `frame-src https://*.frcapi.com` in most cases ([CSP](https://developer.friendlycaptcha.com/docs/v2/guides/csp)).

So for the trial site the choice is between:

- a form backend in the EU (Formspark or Forminit come closest), giving up double opt-in and replacing Friendly Captcha with one the service supports; or
- a German builder or a self-hosted tool that names double opt-in, at the cost of control over the markup or of running another service.

### B. An adapter for the forms of the CMS

The set renders the form, and Fortlet passes the POST to a form handler in the CMS adapter (for TYPO3, in Fortlet Publisher). The handler checks the fields and runs the CMS's existing actions, including mail and double opt-in.

This keeps existing forms and the editors' tools, which makes it a possible **migration path** for a site moving to Fortlet. But it gives up core promises:

- The CMS is back on the visitor's path. Forms fail when the CMS is down, and the CMS needs a route from the public server.
- Fortlet gets a public write path and has to forward visitor data.
- The CMS's signed form cannot be reused, so the handler needs its own checks, kept in step with the form definitions.

If it is built, it should be clearly marked as a transition aid and be optional, so a site without it keeps the full promises.

### C. Fortlet handles submissions itself

Fortlet would check, store and deliver submissions, with mail settings and, for double opt-in, storage of pending submissions with automatic deletion. This keeps the CMS off the path but breaks promises 2 and 4: Fortlet would hold visitor data and accept public writes. It is also the most work. We do not recommend it.

## Recommendation

- **Forms from an external service (A)** fit the concept best. For the trial site, a form backend in the EU with a published form definition and the set's own markup would be the first step. Double opt-in would be given up or moved to a service that offers it.
- **A CMS adapter (B)** only as an optional migration path, documented with what it costs.
- **Newsletter sign-ups** need no new feature: the mapping and the Content Security Policy are enough.

## What Fortlet would need

For option A, nothing in the server itself:

- the form as published data: fields, labels, rules and the service address, defined by the mapping like other content types;
- templates in the set that render the form;
- the service's addresses in the set's `contentSecurityPolicy`.

A generic description of form fields in the documentation could help sets and mappings agree on that data, but it is not needed to start.

## Open questions

- Which service, if any, the site owner can contract with (hosting, DPA, budget). The trial is not an official project, so this waits.
- Whether double opt-in is a legal requirement for these forms or a choice. It decides whether a form backend is enough.
- Whether Friendly Captcha is required, or whether a captcha the service supports is acceptable.
- How editors change forms. Today they edit form definitions in the CMS. With a form backend, the fields would still be published from the CMS, and the service would only receive them. With a builder, editing would move to the service.
