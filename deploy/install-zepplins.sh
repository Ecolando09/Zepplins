#!/usr/bin/env bash
# Installs or updates Zepplins at https://play.latlas.lol/zepplins/ (Ubuntu/Debian, run as root).
#
# Run on the server (the same way as Lego Sky's install-play.sh), giving the commit to install:
#   curl -fsSL https://raw.githubusercontent.com/Ecolando09/Zepplins/<commit>/deploy/install-zepplins.sh | bash -s -- <commit>
#
# What it does: builds the game from that commit in /opt/latlas-play/Zepplins, copies it to
# /var/www/play-sites/zepplins/ (its own folder: Lego Sky's deploys wipe /var/www/play, so
# nothing of Zepplins lives there), and adds a /zepplins/ section to the existing
# play.latlas.lol site in nginx or Caddy, once. It never touches Lego Sky's files or the
# Android signing key.
set -euo pipefail

COMMIT=${1:-}
REPO=${REPO:-https://github.com/Ecolando09/Zepplins.git}
APP=${APP:-/opt/latlas-play/Zepplins}
WEB_ROOT=${WEB_ROOT:-/var/www/play-sites}
WEB=$WEB_ROOT/zepplins
DOMAIN=${DOMAIN:-play.latlas.lol}
CHECK_URL=${CHECK_URL:-https://$DOMAIN}

say() { printf '\n\033[1;33m==> %s\033[0m\n' "$*"; }
die() { printf '\n\033[1;31m!! %s\033[0m\n' "$*"; exit 1; }

[ "$(id -u)" -eq 0 ] || die "Please run this as root."
[ -n "$COMMIT" ] || die "Give the commit to install, like this: ... | bash -s -- <commit>"

say "Looking for the $DOMAIN website on this server"
# The nginx files that really serve the domain: ask nginx itself (nginx -T prints every
# file it loads), then fall back to the usual places Lego Sky's script writes.
NGINX_CONFS=""
if command -v nginx >/dev/null; then
  NGINX_CONFS=$(nginx -T 2>/dev/null | awk -v d="$DOMAIN" '
    /^# configuration file / { f = $4; sub(/:$/, "", f); next }
    $1 == "server_name" { for (i = 2; i <= NF; i++) { n = $i; sub(/;$/, "", n); if (n == d) print f } }' | sort -u | while read -r f; do readlink -f "$f"; done | sort -u || true)
fi
if [ -z "$NGINX_CONFS" ]; then
  for f in /etc/nginx/sites-available/$DOMAIN /etc/nginx/conf.d/$DOMAIN.conf; do
    [ -f "$f" ] && { NGINX_CONFS=$(readlink -f "$f"); break; }
  done
fi
NGINX_CONF=$(echo "$NGINX_CONFS" | head -1)
CADDY_CONF=/etc/caddy/Caddyfile
HAS_CADDY_SITE=no
[ -f "$CADDY_CONF" ] && grep -Eq "^[^#]*\b${DOMAIN//./\\.}\b.*\{" "$CADDY_CONF" && HAS_CADDY_SITE=yes

PORTS=$(ss -tlnp 2>/dev/null | grep -E ':(80|443)\s' || true)
# (Matched in bash itself: "echo | grep -q" under pipefail can come out false even when
# nginx is plainly listening, as Lego Sky's installer found on this server.)
if [ -n "$NGINX_CONF" ] && { [[ $PORTS == *nginx* ]] || [ "$HAS_CADDY_SITE" = no ]; }; then
  SERVER=nginx
elif [ "$HAS_CADDY_SITE" = yes ]; then
  SERVER=caddy
else
  die "No $DOMAIN website found here (looked in nginx and Caddy). Run Lego Sky's install command first, then this one again."
fi
if [ "$SERVER" = nginx ]; then echo "Found nginx, site file(s): $(echo $NGINX_CONFS)"; else echo "Found Caddy, site in $CADDY_CONF"; fi

say "Installing git, rsync and Node.js if they are missing"
need=""
command -v git >/dev/null || need="$need git"
command -v rsync >/dev/null || need="$need rsync"
command -v curl >/dev/null || need="$need curl ca-certificates"
if [ -n "$need" ]; then
  apt-get update -qq
  apt-get install -y -qq $need >/dev/null
fi
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 18 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash - >/dev/null
  apt-get install -y -qq nodejs >/dev/null
fi
echo "Node.js $(node -v)"

say "Getting Zepplins at commit $COMMIT"
mkdir -p "$APP"
[ -d "$APP/.git" ] || git -C "$APP" init -q
git -C "$APP" remote remove origin 2>/dev/null || true
git -C "$APP" remote add origin "$REPO"
git -C "$APP" fetch -q --depth 1 origin "$COMMIT"
git -C "$APP" reset -q --hard FETCH_HEAD
git -C "$APP" clean -qfdx -e node_modules
cd "$APP"
echo "Got $(git log -1 --format='%h %s')"

say "Building the game"
npm ci --no-audit --no-fund --loglevel=error
npm run -s build

say "Copying it to $WEB"
mkdir -p "$WEB"
# downloads/ holds the app files, which are built separately; keep them.
rsync -a --delete --exclude /downloads/ dist/ "$WEB/"
chmod -R a+rX "$WEB_ROOT"

# The Android apps (phone and PSG1), rebuilt only when something in them changed. Signed with
# Lego Sky's key in /etc/latlas-play, which is never replaced or deleted.
if [ -d android ] && [ -f deploy/build-apps.sh ]; then
  say "Android apps"
  bash deploy/build-apps.sh "$WEB/downloads" || echo "!! Couldn't build the apps; the website is updated anyway."
fi

if [ "$SERVER" = nginx ]; then
  say "Adding /zepplins/ to the nginx site"
  if ! nginx -t >/tmp/zepplins-nginx-test 2>&1; then
    cat /tmp/zepplins-nginx-test
    die "nginx's settings already have a problem (before Zepplins changed anything), shown above. Send this output to Claude."
  fi
  CHANGED=no
  for CONF in $NGINX_CONFS; do
    cp "$CONF" "$CONF.zepplins-backup"
    if ! RESULT=$(ZEPPLINS_WEB_ROOT=$WEB_ROOT node deploy/site-block.mjs nginx "$CONF" "$DOMAIN"); then
      echo "Here is the outline of $CONF (server blocks, names and locations only):"
      grep -nE '^\s*(server\b|server_name|listen|root|location|include|return|\})' "$CONF" | head -60 || true
      die "Couldn't change $CONF (left as it was). Send this output to Claude."
    fi
    if [ "$RESULT" = changed ]; then CHANGED=yes; echo "Updated $CONF (backup: $CONF.zepplins-backup)"; fi
  done
  if [ "$CHANGED" = yes ]; then
    if nginx -t 2>/tmp/zepplins-nginx-test; then
      { systemctl reload nginx 2>/dev/null || nginx -s reload; }
      echo "nginx accepted the change and was reloaded."
    else
      for CONF in $NGINX_CONFS; do cp "$CONF.zepplins-backup" "$CONF"; done
      cat /tmp/zepplins-nginx-test
      die "nginx did not accept the change, so the old file was put back. Send this output to Claude."
    fi
  else
    echo "Already there; nothing to change."
  fi
else
  say "Adding /zepplins/ to the Caddy site"
  cp "$CADDY_CONF" "$CADDY_CONF.zepplins-backup"
  RESULT=$(ZEPPLINS_WEB_ROOT=$WEB_ROOT node deploy/site-block.mjs caddy "$CADDY_CONF" "$DOMAIN") || die "Couldn't change $CADDY_CONF (left as it was)."
  if [ "$RESULT" = changed ]; then
    if caddy validate --config "$CADDY_CONF" --adapter caddyfile >/tmp/zepplins-caddy-test 2>&1; then
      { systemctl reload caddy 2>/dev/null || caddy reload --config "$CADDY_CONF" --adapter caddyfile; }
      echo "Added, and Caddy reloaded. (Backup of the old file: $CADDY_CONF.zepplins-backup)"
    else
      cp "$CADDY_CONF.zepplins-backup" "$CADDY_CONF"
      tail -20 /tmp/zepplins-caddy-test
      die "Caddy did not accept the change, so the old file was put back. Send this output to Claude."
    fi
  else
    echo "Already there; nothing to change."
  fi
fi

say "Checking both games answer"
sleep 1
status() { curl -s -o /dev/null -w '%{http_code}' -m 10 -L "$1" || true; }
Z=$(status "$CHECK_URL/zepplins/")
L=$(status "$CHECK_URL/legoplane/")
ok=yes
if [ "$Z" = 200 ]; then echo "Zepplins:  $CHECK_URL/zepplins/ is working."; else echo "!! Zepplins:  $CHECK_URL/zepplins/ answered ${Z:-nothing} instead of 200."; ok=no; fi
if [ "$L" = 200 ]; then echo "Lego Sky:  $CHECK_URL/legoplane/ is still working."; else echo "!! Lego Sky:  $CHECK_URL/legoplane/ answered ${L:-nothing} instead of 200."; ok=no; fi

say "Done"
if [ "$ok" = yes ]; then
  echo "Open https://$DOMAIN/zepplins/ to play."
  [ -s "$WEB/downloads/zepplins.apk" ] && echo "Phone app: https://$DOMAIN/zepplins/downloads/zepplins.apk"
  [ -s "$WEB/downloads/zepplins-psg1.apk" ] && echo "PSG1 app:  https://$DOMAIN/zepplins/downloads/zepplins-psg1.apk"
  true
else
  echo "Something above didn't answer as it should. Send everything this printed to Claude."
  exit 1
fi
