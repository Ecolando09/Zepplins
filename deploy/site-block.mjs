// Adds (or refreshes) the Zepplins block in the play.latlas.lol web server file.
//   node deploy/site-block.mjs nginx /etc/nginx/sites-available/play.latlas.lol
//   node deploy/site-block.mjs caddy /etc/caddy/Caddyfile [play.latlas.lol]
// The block sits between "# zepplins begin" and "# zepplins end" lines. Any old
// copy is taken out and the current one put back, so running it twice changes
// nothing. Prints "changed" or "unchanged"; exits 1 (file untouched) if it
// cannot find where the block goes.
import { readFileSync, writeFileSync } from 'node:fs';

const BEGIN = '# zepplins begin (added by Zepplins/deploy/install-zepplins.sh; it rewrites this part)';
const END = '# zepplins end';
const WEB_ROOT = process.env.ZEPPLINS_WEB_ROOT || '/var/www/play-sites';

const NGINX = [
  BEGIN,
  'location = /zepplins { return 301 /zepplins/; }',
  'location ^~ /zepplins/ {',
  `    root ${WEB_ROOT};`,
  '    try_files $uri $uri/ =404;',
  '    location ^~ /zepplins/assets/ {',
  '        add_header Cache-Control "public, max-age=31536000, immutable";',
  '    }',
  '    location ^~ /zepplins/downloads/ {',
  '        add_header Cache-Control "no-cache";',
  '    }',
  '    location = /zepplins/index.html {',
  '        add_header Cache-Control "no-cache";',
  '    }',
  '}',
  END,
];

const CADDY = [
  BEGIN,
  'redir /zepplins /zepplins/',
  'handle_path /zepplins/* {',
  `    root * ${WEB_ROOT}/zepplins`,
  '    @zepplins_nocache path / /index.html /downloads/*',
  '    header @zepplins_nocache Cache-Control "no-cache"',
  '    header /assets/* Cache-Control "public, max-age=31536000, immutable"',
  '    file_server',
  '}',
  END,
];

export function removeBlock(lines) {
  const out = [];
  let skipping = false;
  for (const line of lines) {
    const t = line.trim();
    if (t.startsWith('# zepplins begin')) { skipping = true; continue; }
    if (skipping) { if (t === END) skipping = false; continue; }
    out.push(line);
  }
  return out;
}

const indentOf = (line) => line.match(/^\s*/)[0];
const indent = (block, pad) => block.map((l) => pad + l);

/** nginx: before `location /ws` in every server block that has one. */
export function addNginx(text) {
  const lines = removeBlock(text.split('\n'));
  const out = [];
  let count = 0;
  for (const line of lines) {
    if (/^\s*location\s+\/ws\b/.test(line)) {
      out.push(...indent(NGINX, indentOf(line)));
      count++;
    }
    out.push(line);
  }
  if (!count) throw new Error('no "location /ws" found: is this the play.latlas.lol site file?');
  return { text: out.join('\n'), count };
}

/** Caddy: inside the site's block, before its catch-all `handle {`. */
export function addCaddy(text, domain = 'play.latlas.lol') {
  const lines = removeBlock(text.split('\n'));
  const start = lines.findIndex((l) => new RegExp(`^\\s*(\\S+\\s*,\\s*)*${domain.replace(/\./g, '\\.')}(\\s*,\\s*\\S+)*\\s*\\{\\s*$`).test(l));
  if (start < 0) throw new Error(`no "${domain} {" site found in the Caddyfile`);
  let depth = 0;
  let at = -1;
  let close = -1;
  for (let i = start; i < lines.length; i++) {
    const l = lines[i].replace(/#.*/, '');
    if (i > start && depth === 1 && /^\s*handle\s*\{\s*$/.test(l) && at < 0) at = i;
    depth += (l.match(/\{/g) || []).length - (l.match(/\}/g) || []).length;
    if (depth === 0) { close = i; break; }
  }
  if (close < 0) throw new Error('the site block in the Caddyfile is not closed');
  if (at < 0) at = close; // no catch-all handle: put it at the end of the site block
  const pad = at === close ? indentOf(lines[start]) + '    ' : indentOf(lines[at]);
  lines.splice(at, 0, ...indent(CADDY, pad));
  return { text: lines.join('\n'), count: 1 };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [kind, file, domain] = process.argv.slice(2);
  const before = readFileSync(file, 'utf8');
  try {
    const { text } = kind === 'nginx' ? addNginx(before) : addCaddy(before, domain);
    if (text === before) {
      console.log('unchanged');
    } else {
      writeFileSync(file, text);
      console.log('changed');
    }
  } catch (e) {
    console.error(`Could not add Zepplins to ${file}: ${e.message}`);
    process.exit(1);
  }
}
