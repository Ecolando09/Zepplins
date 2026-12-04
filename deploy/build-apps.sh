#!/usr/bin/env bash
# Builds Zepplins' two Android apps on the server and puts them in the downloads folder
# (plan section 12). Run by install-zepplins.sh from the checkout; a failure here is reported
# but never stops the website update.
#   bash deploy/build-apps.sh /var/www/play-sites/zepplins/downloads
#
# Each app is rebuilt only when what goes into it changed (a hash of its inputs, kept beside the
# built APK in /opt/latlas-play/zepplins-apk). Outputs, with a small file giving version and size:
#   zepplins.apk       + zepplins.json        the phone app (the live site, and a copy for offline)
#   zepplins-psg1.apk  + zepplins-psg1.json   the PSG1 app (its own copy, always)
# Signs with Lego Sky's key in /etc/latlas-play (deploy/build-apk.sh): never replaced or deleted.
set -euo pipefail

DL=${1:?usage: build-apps.sh DOWNLOADS_DIR}
APK_DIR=${APK_DIR:-/opt/latlas-play/zepplins-apk}
cd "$(dirname "$0")/.."
mkdir -p "$APK_DIR" "$DL"
failed=0

hash_of() { find "$@" -type f 2>/dev/null | sort | xargs sha256sum | sha256sum | cut -c1-16; }
GAME_INPUTS=(src public index.html vite.config.js package-lock.json)
VC=$(sed -n 's/.*android:versionCode="\([0-9]*\)".*/\1/p' android/AndroidManifest.xml)
VN=$(sed -n 's/.*android:versionName="\([^"]*\)".*/\1/p' android/AndroidManifest.xml)

# build NAME VARIANT NPM_SCRIPT
build() {
  local name=$1 variant=$2 script=$3 h
  h=$(hash_of android deploy/build-apk.sh "${GAME_INPUTS[@]}")
  if [ -s "$APK_DIR/$name.apk" ] && [ "$(cat "$APK_DIR/$name.hash" 2>/dev/null)" = "$h" ]; then
    echo "$name.apk: nothing changed, keeping the one already built"
  elif npm run -s "$script" >/dev/null && bash deploy/build-apk.sh "$APK_DIR/$name.apk" "$variant"; then
    echo "$h" >"$APK_DIR/$name.hash"
  else
    echo "!! Couldn't build $name.apk"
    failed=1
  fi
  if [ -s "$APK_DIR/$name.apk" ]; then
    cp "$APK_DIR/$name.apk" "$DL/$name.apk.tmp" && mv "$DL/$name.apk.tmp" "$DL/$name.apk"
    printf '{"versionCode":%s,"versionName":"%s","size":%s}\n' "$VC" "$VN" "$(stat -c %s "$DL/$name.apk")" >"$DL/$name.json"
    echo "Download: $name.apk ($(du -h "$DL/$name.apk" | cut -f1))"
  fi
}

build zepplins phone build:app
build zepplins-psg1 psg1 build:psg1
chmod -R a+rX "$DL"
exit $failed
