#!/bin/bash
# Keeps this Mac awake while it is on power and "Keep the server awake on power" is on in the settings of OpenVOD.
#
#   keep-awake.sh install     starts it now and at every login
#   keep-awake.sh uninstall   stops it and removes everything that install made
#   keep-awake.sh status      tells what it does
#   keep-awake.sh run         runs it in this window, without installing
#
# OpenVOD is expected at http://localhost:3000. For another address: VOD_API=http://localhost:4000 keep-awake.sh install
#
# Closing the lid of a MacBook still puts it to sleep, unless a display, a keyboard and a mouse are connected as well.
set -u

API=${VOD_API:-http://localhost:3000}
EVERY=${VOD_EVERY:-20}
NAME=local.vod.keep-awake
HOME_DIR="$HOME/Library/Application Support/vod"
SCRIPT="$HOME_DIR/keep-awake.sh"
AGENT="$HOME/Library/LaunchAgents/$NAME.plist"
SERVICE="gui/$(id -u)/$NAME"

on_power() { pmset -g ps | head -1 | grep -q 'AC Power'; }

run() {
  local keeper='' wanted=false misses=0 power awake answer
  trap '[ -n "$keeper" ] && kill "$keeper" 2>/dev/null' EXIT
  trap 'exit 0' INT TERM
  while :; do
    if on_power; then power=true; else power=false; fi
    if [ -n "$keeper" ] && kill -0 "$keeper" 2>/dev/null; then awake=true; else awake=false; keeper=''; fi

    answer=$(curl -s --max-time 5 -H 'Content-Type: application/json' -d "{\"on_power\":$power,\"awake\":$awake}" "$API/api/awake/report")
    case $answer in
      '{"enabled":true}') wanted=true; misses=0 ;;
      '{"enabled":false}') wanted=false; misses=0 ;;
      # OpenVOD may be restarting. If it stays away, there is nothing to stay awake for.
      *) misses=$((misses + 1)); [ "$misses" -ge 15 ] && wanted=false ;;
    esac

    if $wanted && $power; then
      # -s: no sleep, and only on power. -w: ends together with this script, however that ends.
      if ! $awake; then caffeinate -s -w $$ & keeper=$!; sleep 1; continue; fi
    elif $awake; then
      kill "$keeper" 2>/dev/null; wait "$keeper" 2>/dev/null; keeper=''; sleep 1; continue
    fi
    # In the background, so that a signal is handled at once
    sleep "$EVERY" & wait $!
  done
}

install() {
  [ "$(uname)" = Darwin ] || { echo 'This helper is for macOS. On Linux, turn off sleep in the settings of the system.' >&2; exit 1; }
  case $API in *[!A-Za-z0-9:/._-]*) echo 'VOD_API has characters that an address can not have.' >&2; exit 1 ;; esac
  mkdir -p "$HOME_DIR" "$(dirname "$AGENT")"
  # A copy, so that it goes on when this folder is moved or on another branch
  if [ ! "$0" -ef "$SCRIPT" ]; then cp "$0" "$SCRIPT"; fi
  chmod 755 "$SCRIPT"
  cat > "$AGENT" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$NAME</string>
  <key>ProgramArguments</key><array><string>/bin/bash</string><string>$SCRIPT</string><string>run</string></array>
  <key>EnvironmentVariables</key><dict><key>VOD_API</key><string>$API</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
</dict>
</plist>
PLIST
  launchctl bootout "$SERVICE" 2>/dev/null
  # The old one needs a moment to end
  for _ in 1 2 3 4 5; do launchctl bootstrap "gui/$(id -u)" "$AGENT" 2>/dev/null && break; sleep 1; done
  launchctl print "$SERVICE" >/dev/null 2>&1 || { echo 'macOS did not start the helper.' >&2; exit 1; }
  echo 'Installed. It follows the switch in the settings of OpenVOD.'
}

uninstall() {
  launchctl bootout "$SERVICE" 2>/dev/null
  rm -f "$AGENT" "$SCRIPT"
  rmdir "$HOME_DIR" 2>/dev/null
  echo 'Removed. The Mac sleeps as usual.'
}

status() {
  if launchctl print "$SERVICE" >/dev/null 2>&1; then echo 'The helper is running.'; else echo 'The helper is not running.'; fi
  if on_power; then echo 'The Mac is on power.'; else echo 'The Mac is on battery.'; fi
  echo "OpenVOD says: $(curl -s --max-time 5 "$API/api/awake" || echo "no answer from $API")"
}

case ${1:-} in
  run | install | uninstall | status) "$1" ;;
  *) sed -n '2,12s/^# \{0,1\}//p' "$0"; exit 1 ;;
esac
