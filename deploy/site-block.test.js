import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { addNginx, addCaddy } from './site-block.mjs';

const fixture = (name) => readFileSync(new URL(`./test-fixtures/${name}`, import.meta.url), 'utf8');

describe('nginx', () => {
  for (const name of ['lego-sky-nginx.conf', 'lego-sky-nginx-certbot.conf']) {
    it(`adds the block once, before /ws, in ${name}`, () => {
      const once = addNginx(fixture(name));
      expect(once.count).toBe(1);
      expect(once.text.indexOf('location ^~ /zepplins/')).toBeLessThan(once.text.indexOf('location /ws'));
      expect(once.text.match(/zepplins begin/g)).toHaveLength(1);
      expect(addNginx(once.text).text).toBe(once.text);
    });
  }
  it('refuses a file with no /ws', () => {
    expect(() => addNginx('server { listen 80; }')).toThrow();
  });
});

describe('caddy', () => {
  it('adds the block once, before the catch-all handle', () => {
    const src = 'example.com {\n    respond "hi"\n}\n' + fixture('lego-sky-Caddyfile');
    const once = addCaddy(src);
    const t = once.text;
    expect(t.indexOf('handle_path /zepplins/*')).toBeGreaterThan(t.indexOf('handle /ws'));
    expect(t.indexOf('handle_path /zepplins/*')).toBeLessThan(t.lastIndexOf('handle {'));
    expect(t.match(/zepplins begin/g)).toHaveLength(1);
    expect(t.startsWith('example.com {\n    respond "hi"\n}\n')).toBe(true);
    expect(addCaddy(t).text).toBe(t);
  });
});
