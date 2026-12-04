#!/usr/bin/env bash
# Keeps https://play.latlas.lol/zepplins/ up to date by itself (Ubuntu/Debian, run as root).
#
# Set it up once, on the server:
#   curl -fsSL https://raw.githubusercontent.com/Ecolando09/Zepplins/<commit>/deploy/auto-update.sh -o /usr/local/bin/zepplins-auto-update && bash /usr/local/bin/zepplins-auto-update install
# (the setup gives the file permission to run, which curl -o does not)
#
# Every 5 minutes a timer asks GitHub for the newest commit on the game's branch (a read-only
# question: no keys or passwords). When there is one it hasn't installed, it runs that commit's
# install-zepplins.sh, the same command the owner used to paste. A commit that fails to install
# is not tried again; the next new one is. It never touches Lego Sky, /var/www/play or the
# Android signing key.
#
#   zepplins-auto-update install     set up (or update) the timer, then check straight away
#   zepplins-auto-update now         check now
#   zepplins-auto-update status      what is installed, what is newest, the last lines of the log
#   zepplins-auto-update branch X    follow branch X from now on
#   zepplins-auto-update off | on    stop or restart the timer
#   zepplins-auto-update uninstall   remove the timer (the game stays as it is)
set -euo pipefail

SELF=/usr/local/bin/zepplins-auto-update
CONF=/etc/zepplins-auto-update.conf
STATE=${STATE:-/var/lib/zepplins-auto-update}
LOG=${LOG:-/var/log/zepplins-auto-update.log}
REPO=${REPO:-https://github.com/Ecolando09/Zepplins.git}
RAW=${RAW:-https://raw.githubusercontent.com/Ecolando09/Zepplins}
APP=${APP:-/opt/latlas-play/Zepplins}
BRANCH=claude/dreamy-hamilton-rlyujh
# shellcheck disable=SC1090
[ -f "$CONF" ] && . "$CONF"

say() { printf '%s\n' "$*"; }
die() { printf '!! %s\n' "$*" >&2; exit 1; }
stamp() { date '+%Y-%m-%d %H:%M:%S'; }

[ "$(id -u)" -eq 0 ] || die "Please run this as root."

latest() { git ls-remote "$REPO" "refs/heads/$BRANCH" 2>/dev/null | cut -f1; }

check() {
  mkdir -p "$STATE"
  # one check at a time
  exec 9>"$STATE/lock"
  flock -n 9 || { say "Another check is running."; return 0; }
  local want have failed
  want=$(latest)
  [ -n "$want" ] || { say "$(stamp) couldn't ask GitHub about branch $BRANCH (no internet, or no such branch)."; return 0; }
  have=$(cat "$STATE/installed" 2>/dev/null || true)
  failed=$(cat "$STATE/failed" 2>/dev/null || true)
  if [ "$want" = "$have" ]; then return 0; fi
  if [ "$want" = "$failed" ]; then return 0; fi
  say "$(stamp) new version $want on $BRANCH (was ${have:-none}): installing"
  local script
  script=$(mktemp)
  if ! curl -fsSL "$RAW/$want/deploy/install-zepplins.sh" -o "$script"; then
    say "$(stamp) couldn't download the install script; will try again next time."
    rm -f "$script"
    return 0
  fi
  if ${INSTALL:-bash} "$script" "$want"; then
    echo "$want" >"$STATE/installed"
    rm -f "$STATE/failed"
    say "$(stamp) installed $want"
    # keep this updater the same as the version just installed
    if [ -f "$APP/deploy/auto-update.sh" ] && ! cmp -s "$APP/deploy/auto-update.sh" "$SELF"; then
      install -m 755 "$APP/deploy/auto-update.sh" "$SELF.new" && mv "$SELF.new" "$SELF"
      say "$(stamp) the updater itself was updated"
    fi
  else
    echo "$want" >"$STATE/failed"
    say "$(stamp) !! installing $want failed (output above). The site keeps the last good version; this one won't be tried again."
  fi
  rm -f "$script"
}

case "${1:-now}" in
  install)
    command -v git >/dev/null || { apt-get update -qq; apt-get install -y -qq git >/dev/null; }
    [ "$(readlink -f "$0")" = "$SELF" ] || install -m 755 "$0" "$SELF"
    chmod 755 "$SELF" # curl -o leaves it without permission to run
    [ -f "$CONF" ] || printf '# Settings for zepplins-auto-update\nBRANCH=%s\n' "$BRANCH" >"$CONF"
    mkdir -p "$STATE"
    touch "$LOG"
    if command -v systemctl >/dev/null && [ -d /run/systemd/system ]; then
      cat >/etc/systemd/system/zepplins-auto-update.service <<EOF
[Unit]
Description=Install the newest Zepplins if there is one
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
ExecStart=/bin/sh -c 'bash $SELF now >>$LOG 2>&1'
EOF
      cat >/etc/systemd/system/zepplins-auto-update.timer <<EOF
[Unit]
Description=Check for a new Zepplins every 5 minutes

[Timer]
OnBootSec=2min
OnUnitActiveSec=5min
Persistent=true

[Install]
WantedBy=timers.target
EOF
      systemctl daemon-reload
      systemctl enable --now zepplins-auto-update.timer >/dev/null
      say "Timer set up: every 5 minutes, the server checks for a new Zepplins on branch $BRANCH."
    else
      echo "*/5 * * * * root bash $SELF now >>$LOG 2>&1" >/etc/cron.d/zepplins-auto-update
      say "Set up with cron: every 5 minutes, the server checks for a new Zepplins on branch $BRANCH."
    fi
    # the version already live counts as installed, if the owner installed it by hand
    if [ ! -f "$STATE/installed" ] && [ -d "$APP/.git" ]; then git -C "$APP" rev-parse HEAD >"$STATE/installed" 2>/dev/null || true; fi
    say "Checking now (this can take a few minutes if there is a new version)..."
    bash "$SELF" now 2>&1 | tee -a "$LOG"
    bash "$SELF" status
    ;;
  now) check ;;
  status)
    say "Following branch:  $BRANCH"
    say "Installed:         $(cat "$STATE/installed" 2>/dev/null || echo 'nothing yet')"
    say "Newest on GitHub:  $(latest || true)"
    [ -f "$STATE/failed" ] && say "Failed (skipped):  $(cat "$STATE/failed")"
    if command -v systemctl >/dev/null && systemctl is-enabled zepplins-auto-update.timer >/dev/null 2>&1; then
      say "Timer:             $(systemctl is-active zepplins-auto-update.timer), next check $(systemctl show zepplins-auto-update.timer -p NextElapseUSecRealtime --value 2>/dev/null)"
    elif [ -f /etc/cron.d/zepplins-auto-update ]; then say "Timer:             cron, every 5 minutes"
    else say "Timer:             off"; fi
    say "Last lines of $LOG:"
    grep -E '^[0-9]{4}-' "$LOG" 2>/dev/null | tail -5 || true
    ;;
  branch)
    [ -n "${2:-}" ] || die "Give the branch, like this: zepplins-auto-update branch <name>"
    printf '# Settings for zepplins-auto-update\nBRANCH=%s\n' "$2" >"$CONF"
    rm -f "$STATE/failed"
    say "Now following branch $2."
    ;;
  off)
    systemctl disable --now zepplins-auto-update.timer 2>/dev/null || true
    [ -f /etc/cron.d/zepplins-auto-update ] && mv /etc/cron.d/zepplins-auto-update "$STATE/cron.off"
    say "Automatic updates are off. Turn them back on with: zepplins-auto-update on"
    ;;
  on)
    if [ -f /etc/systemd/system/zepplins-auto-update.timer ]; then systemctl enable --now zepplins-auto-update.timer >/dev/null
    elif [ -f "$STATE/cron.off" ]; then mv "$STATE/cron.off" /etc/cron.d/zepplins-auto-update; fi
    say "Automatic updates are on."
    ;;
  uninstall)
    systemctl disable --now zepplins-auto-update.timer 2>/dev/null || true
    rm -f /etc/systemd/system/zepplins-auto-update.timer /etc/systemd/system/zepplins-auto-update.service /etc/cron.d/zepplins-auto-update
    systemctl daemon-reload 2>/dev/null || true
    say "Automatic updates removed. The game stays as it is; $SELF can be deleted."
    ;;
  *) die "Unknown: $1 (use install, now, status, branch, off, on or uninstall)" ;;
esac
