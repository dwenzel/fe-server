import { defineConfig } from 'vitepress';

const repository = 'https://github.com/dwenzel/fe-server';

const section = (text, items) => ({
  text,
  items: items.map(([label, link]) => ({ text: label, link }))
});

export default defineConfig({
  title: 'Frontend Server Fortlet',
  description: 'Documentation of the Frontend Server Fortlet: operation, template sets, publishing and development',
  lang: 'en',
  // The site is served from https://dwenzel.github.io/fe-server/
  base: '/fe-server/',
  markdown: {
    config: (md) => {
      // Handlebars expressions in inline code are shown, not evaluated by Vue
      md.renderer.rules.code_inline = (tokens, index, options, env, self) =>
        `<code v-pre${self.renderAttrs(tokens[index])}>${md.utils.escapeHtml(tokens[index].content)}</code>`;
    }
  },
  themeConfig: {
    nav: [
      { text: 'Getting started', link: '/getting-started' },
      { text: 'Operators', link: '/operators/', activeMatch: '^/operators/' },
      { text: 'Template sets', link: '/templates/', activeMatch: '^/templates/' },
      { text: 'Publishers', link: '/publishers/', activeMatch: '^/publishers/' },
      { text: 'Contributors', link: '/contributors/', activeMatch: '^/(contributors|testing)/' },
      { text: 'API', link: '/reference/api' }
    ],
    sidebar: [
      section('Introduction', [
        ['Why?', '/why'],
        ['Getting started', '/getting-started'],
        ['Concept', '/concept'],
        ['Content model', '/content-model']
      ]),
      section('Operators', [
        ['Installation', '/operators/'],
        ['Container image', '/operators/container'],
        ['Settings', '/operators/settings'],
        ['Deploying a template set', '/operators/template-sets'],
        ['Page cache', '/operators/page-cache'],
        ['Compression', '/operators/compression'],
        ['Caching in browsers', '/operators/client-caching'],
        ['Endpoints of other systems', '/operators/endpoints'],
        ['Images and other files', '/operators/files'],
        ['Full text search', '/operators/search'],
        ['Running the server', '/operators/running']
      ]),
      section('Template set authors', [
        ['Structure of a set', '/templates/'],
        ['Type definitions', '/templates/types'],
        ['Handlebars templates', '/templates/handlebars'],
        ['Helpers', '/templates/helpers'],
        ['Menus', '/templates/menus'],
        ['Selections', '/templates/selections'],
        ['Shared data', '/templates/shared-data'],
        ['Views', '/templates/views'],
        ['Record pages', '/templates/record-pages'],
        ['Email protection', '/templates/email-protection'],
        ['Search', '/templates/search'],
        ['Error pages', '/templates/error-pages'],
        ['Content Security Policy', '/templates/content-security-policy']
      ]),
      section('Publisher authors', [
        ['Publishing content', '/publishers/'],
        ['Pages', '/publishers/pages'],
        ['Items and slots', '/publishers/items'],
        ['Selections', '/publishers/selections'],
        ['Files', '/publishers/files'],
        ['Batches', '/publishers/batches'],
        ['Targets and status', '/publishers/targets']
      ]),
      section('Contributors', [
        ['Development', '/contributors/'],
        ['Architecture', '/contributors/architecture'],
        ['Test isolation', '/testing/test-isolation']
      ]),
      section('Evaluation', [
        ['Proof of concept', '/evaluation/'],
        ['Research: forms', '/evaluation/forms']
      ]),
      section('Reference', [
        ['API', '/reference/api']
      ])
    ],
    outline: [2, 3],
    search: { provider: 'local' },
    socialLinks: [{ icon: 'github', link: repository }],
    editLink: { pattern: `${repository}/edit/main/documentation/:path`, text: 'Edit this page on GitHub' }
  }
});
