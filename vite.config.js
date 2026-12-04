import { defineConfig } from 'vite';

// base './' so the same build works at play.latlas.lol/zepplins/ and, later,
// inside the phone and PSG1 apps (section 10 of docs/plans/01-zepplins-plan.md).
export default defineConfig({
  base: './',
  build: { outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 1000 },
  test: { include: ['src/**/*.test.js', 'deploy/**/*.test.js', 'tools/**/*.test.mjs'] },
});
