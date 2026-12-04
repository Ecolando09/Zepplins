import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { addNginx, addCaddy, removeBlock } from './site-block.mjs';

const fixture = (name) => readFileSync(new URL(`./test-fixtures/${name}`, import.meta.url), 'utf8');

describe('nginx', () => {
  for (const name of ['lego-sky-nginx.conf', 'lego-sky-nginx-certbot.conf']) {
    it(`adds the block once, inside the page-serving server block, in ${name}`, () => {
      const once = addNginx(fixture(name));
      expect(once.count).toBe(1);
      expect(once.text.match(/zepplins begin/g)).toHaveLength(1);
      // inside the block that has the root, and not in certbot's redirect-only block
      const zep = once.text.indexOf('location ^~ /zepplins/');
      expect(zep).toBeGreaterThan(once.text.indexOf('root /var/www/play'));
      const redirect = once.text.indexOf('if ($host');
      if (redirect >= 0) expect(zep).toBeLessThan(redirect);
      expect(addNginx(once.text).text).toBe(once.text);
    });
  }
  it('handles a hand-made file with no /ws and other sites in it', () => {
    const src = fixture('handmade-nginx.conf');
    const once = addNginx(src);
    expect(once.count).toBe(1);
    const t = once.text;
    const zep = t.indexOf('location ^~ /zepplins/');
    expect(zep).toBeGreaterThan(t.indexOf('server_name play.latlas.lol'));
    expect(zep).toBeGreaterThan(t.indexOf('a } brace in a string'));
    expect(zep).toBeLessThan(t.indexOf('if ($host'));
    expect(t.slice(0, t.indexOf('server_name play.latlas.lol'))).not.toContain('zepplins');
    expect(t).toContain('\t# zepplins begin'); // takes the file's own indentation
    expect(addNginx(t).text).toBe(t);
    // and comes out again cleanly
    expect(removeBlock(t.split('\n')).join('\n')).toBe(src);
  });
  it('ignores a different site with a similar name', () => {
    expect(() => addNginx('server {\n  server_name play.latlas.lol.example;\n  root /x;\n}\n')).toThrow();
    expect(() => addNginx('server {\n  server_name myplay.latlas.lol;\n  root /x;\n}\n')).toThrow();
  });
  it('refuses a file with no site for the domain', () => {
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
