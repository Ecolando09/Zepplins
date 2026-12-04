# Deploying Zepplins

`install-zepplins.sh` puts the game on https://play.latlas.lol/zepplins/. The owner runs it on
the server as root (see the command in `CLAUDE.md`). It:

1. stops if not root, or if there is no play.latlas.lol site in nginx or Caddy (Lego Sky's
   `install-play.sh` makes that site);
2. installs git, rsync and Node.js only if missing;
3. fetches the given commit into `/opt/latlas-play/Zepplins`, runs `npm ci` and `npm run build`;
4. copies `dist/` to `/var/www/play-sites/zepplins/` (never `/var/www/play`, which Lego Sky's
   deploys wipe), keeping `downloads/`;
5. adds the `/zepplins/` section to the site with `site-block.mjs`, between
   `# zepplins begin` and `# zepplins end` lines. nginx: it asks `nginx -T` which files name
   the domain in a `server_name`, and puts the section at the end of every server block for
   the domain that serves pages (has a `root`, `location` or `proxy_pass`), skipping
   certbot's redirect-only block; where it sits does not matter to nginx. Caddy: before the
   site's catch-all `handle`. It stops first if `nginx -t` already fails, backs the file up,
   checks the result with `nginx -t` or `caddy validate`, and puts the backup back if the
   check fails. A second run changes nothing. If it cannot place the section it prints an
   outline of the file (server blocks, names, locations) to send back;
6. checks `/zepplins/` and `/legoplane/` both answer 200.

## Testing it in a cloud session

`npm test` covers `site-block.mjs` against copies of Lego Sky's files in `test-fixtures/`
(`lego-sky-nginx.conf`, the same as certbot leaves it, `lego-sky-Caddyfile`) and a hand-made
nginx file with no `/ws` and two sites (`handmade-nginx.conf`), like the live server's turned out to be.

For a full run, commit first, then:

```bash
apt-get install -y nginx caddy
# nginx: cloud containers have no IPv6, so drop the [::] lines from the test copy
grep -v '\[::\]' deploy/test-fixtures/lego-sky-nginx.conf > /etc/nginx/sites-available/play.latlas.lol
ln -sf /etc/nginx/sites-available/play.latlas.lol /etc/nginx/sites-enabled/; rm -f /etc/nginx/sites-enabled/default
mkdir -p /var/www/play/legoplane && echo ok > /var/www/play/legoplane/index.html
nginx
REPO=$PWD CHECK_URL=http://localhost bash deploy/install-zepplins.sh $(git rev-parse HEAD)
node tools/tests/load.mjs http://localhost/zepplins/
```

For Caddy, stop nginx and remove its play.latlas.lol site, put `127.0.0.1 play.latlas.lol` in
`/etc/hosts` and `play.latlas.lol` in `NO_PROXY`, and use a Caddyfile with a global block of
`local_certs`, `skip_install_trust`, `http_port 8080`, `https_port 8443` followed by the
fixture. Run with `CHECK_URL=https://play.latlas.lol:8443` and curl wrapped in `-k`.

## Automatic updates (`auto-update.sh`)

Set up once on the server (as root); afterwards the server installs each new push by itself:

```bash
curl -fsSL https://raw.githubusercontent.com/Ecolando09/Zepplins/<commit>/deploy/auto-update.sh -o /usr/local/bin/zepplins-auto-update && bash /usr/local/bin/zepplins-auto-update install
```

A systemd timer (cron if there is no systemd) runs `zepplins-auto-update now` every 5 minutes:
`git ls-remote` asks GitHub for the newest commit on the branch in `/etc/zepplins-auto-update.conf`
(default `claude/dreamy-hamilton-rlyujh`); if it is not the one in
`/var/lib/zepplins-auto-update/installed`, it downloads that commit's `install-zepplins.sh` and
runs it. A commit that fails is written to `failed` and not retried. After an install it copies
the checkout's `deploy/auto-update.sh` over itself. Log: `/var/log/zepplins-auto-update.log`.
Other commands: `status`, `branch <name>` (a new session's branch), `off`, `on`, `uninstall`.
Tested in a cloud session with a stand-in installer (`REPO`, `RAW`, `STATE`, `INSTALL` can be
overridden); the timer itself was not, as cloud containers have no systemd.

## The Android apps

`install-zepplins.sh` runs `deploy/build-apps.sh`, which builds the phone app and the PSG1 app
(`deploy/build-apk.sh`, Lego Sky's script renamed) into `/var/www/play-sites/zepplins/downloads/`:
`zepplins.apk`, `zepplins-psg1.apk`, and a small `.json` beside each with its version and size.
They are rebuilt only when something that goes into them changed (hashes kept in
`/opt/latlas-play/zepplins-apk/`). A failure there is reported and the website is updated anyway.

They are signed with **Lego Sky's key**, `/etc/latlas-play/android-release.keystore` (alias
`legosky`, password in `android-keystore-pass` beside it). The scripts make it only if it is
missing and never replace or delete it: Android only installs an update signed with the same key.

To build one by hand in a test machine (with a throwaway key):

```bash
npm run build:app && KEYSTORE=/tmp/k/test.keystore PASS_FILE=/tmp/k/pass bash deploy/build-apk.sh /tmp/zepplins.apk
```
