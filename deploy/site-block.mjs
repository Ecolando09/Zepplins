// Adds (or refreshes) the Zepplins block in the play.latlas.lol web server file.
//   node deploy/site-block.mjs nginx /etc/nginx/sites-available/play.latlas.lol [play.latlas.lol]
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
  // The world's map data: packed JSON, sent compressed. The packs' folder is named after
  // the world's version; the manifest (which names it) is always checked again.
  '    location ^~ /zepplins/world/ {',
  '        gzip on;',
  '        gzip_types application/json;',
  '        add_header Cache-Control "public, max-age=86400";',
  '    }',
  '    location = /zepplins/world/manifest.json {',
  '        add_header Cache-Control "no-cache";',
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
  '    encode gzip',
  '    @zepplins_nocache path / /index.html /downloads/* /world/manifest.json',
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

/**
 * Splits nginx text into `server { ... }` blocks: [{ start, end }] line numbers, where
 * `end` is the line holding the block's closing brace. Comments and quoted strings are ignored.
 */
export function serverBlocks(lines) {
  const blocks = [];
  let depth = 0;
  let open = null; // { start, depth } of the server block we are in
  lines.forEach((raw, i) => {
    const line = raw.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, '""').replace(/#.*/, '');
    for (const m of line.matchAll(/\bserver\s*\{|\{|\}/g)) {
      if (m[0] === '}') {
        depth--;
        if (open && depth === open.depth) {
          blocks.push({ start: open.start, end: i });
          open = null;
        }
      } else {
        if (m[0] !== '{' && !open) open = { start: i, depth };
        depth++;
      }
    }
  });
  return blocks;
}

/**
 * nginx: inside every server block for the domain that serves pages (has a `root`,
 * `location` or `proxy_pass`), just before its closing brace. Blocks that only redirect
 * (certbot's port-80 block) are left alone. Where the block sits in the server block
 * makes no difference to nginx: `location =` and `location ^~` win however they are ordered.
 */
export function addNginx(text, domain = 'play.latlas.lol') {
  const lines = removeBlock(text.split('\n'));
  const nameRe = new RegExp(`^\\s*server_name\\s[^;]*(?<![\\w.-])${domain.replace(/\./g, '\\.')}(?![\\w.-])`);
  const targets = serverBlocks(lines).filter(({ start, end }) => {
    const body = lines.slice(start, end + 1).map((l) => l.replace(/#.*/, ''));
    return body.some((l) => nameRe.test(l)) && body.some((l) => /^\s*(root|location|proxy_pass)\b/.test(l));
  });
  if (!targets.length) throw new Error(`no server block for ${domain} that serves pages`);
  for (const { start, end } of [...targets].reverse()) {
    const closing = lines[end];
    if (closing.replace(/#.*/, '').trim() !== '}') throw new Error(`the closing brace on line ${end + 1} shares its line; can't place the block safely`);
    const inner = lines.slice(start + 1, end).find((l) => l.trim());
    const pad = inner ? indentOf(inner) : indentOf(lines[start]) + '    ';
    lines.splice(end, 0, ...indent(NGINX, pad));
  }
  return { text: lines.join('\n'), count: targets.length };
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
    const { text } = kind === 'nginx' ? addNginx(before, domain) : addCaddy(before, domain);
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
