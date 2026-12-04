// Runs every browser test in this folder, in order. Needs a fresh `npm run build`.
import { spawnSync } from 'node:child_process';
const tests = ['load.mjs', 'globe.mjs', 'tools.mjs', 'voyage.mjs', 'apps.mjs', 'sheets.mjs'];
let failed = 0;
for (const t of tests) {
  const r = spawnSync(process.execPath, [new URL(t, import.meta.url).pathname], { stdio: 'inherit' });
  if (r.status !== 0) failed++;
}
process.exit(failed ? 1 : 0);
