import { defineConfig } from 'vite';

// base './' so the same build works at play.latlas.lol/zepplins/ and inside the phone and PSG1
// apps (sections 10 and 12 of docs/plans/01-zepplins-plan.md). Three builds of the same game:
//   vite build                 the website (dist/)
//   vite build --mode app      the phone app's copy for when the phone is offline (dist-app/)
//   vite build --mode psg1     the PSG1 app's copy (dist-psg1/): always in PSG1 mode, a fixed
//                              620 px wide page, the app's buttons passed in by the app
// __PSG1__ and __BUNDLED__ (inside an app, not on the website) are fixed at build time, so the
// website carries none of the app-only paths.
export default defineConfig(({ mode }) => {
  const psg1 = mode === 'psg1';
  const app = mode === 'app';
  return {
    base: './',
    define: { __PSG1__: JSON.stringify(psg1), __BUNDLED__: JSON.stringify(psg1 || app) },
    plugins: psg1 ? [psg1Page()] : app ? [appPage()] : [],
    build: { outDir: psg1 ? 'dist-psg1' : app ? 'dist-app' : 'dist', emptyOutDir: true, chunkSizeWarningLimit: 1000 },
    test: { include: ['src/**/*.test.js', 'deploy/**/*.test.js', 'tools/**/*.test.mjs'] },
  };
});

/** Inside an app there is no "Add to Home screen": no manifest link. */
const noManifest = (html) => html.replace(/\s*<link rel="manifest"[^>]*>/, '');

function appPage() {
  return {
    name: 'app-page',
    transformIndexHtml: { order: 'pre', handler: (html) => noManifest(html) },
  };
}

/** The PSG1 page: a fixed 620 px wide layout (the PSG1 app's page is about 620 x 540). */
function psg1Page() {
  return {
    name: 'psg1-page',
    transformIndexHtml: {
      order: 'pre',
      handler: (html) => noManifest(html)
        .replace(/<meta name="viewport"[^>]*>/, '<meta name="viewport" content="width=620, user-scalable=no" />')
        .replace('<body>', '<body class="psg1 pad">'),
    },
  };
}
