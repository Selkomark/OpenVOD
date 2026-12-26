#!/bin/bash
# Keeps this Mac awake while it is on power and "Keep the server awake on power" is on in the settings of OpenVOD.
#
#   keep-awake.sh install     starts it now and at every login
#   keep-awake.sh uninstall   stops it and removes everything that install made
#   keep-awake.sh status      tells what it does
#   keep-awake.sh run         runs it in this window, without installing
#
# OpenVOD opens no port, so this asks inside its api container. It finds that by the folder that OpenVOD was started from,
# which is the one that keep-awake is in. For another folder: VOD_FOLDER=/path/to/openvod keep-awake.sh install
#
# Closing the lid of a MacBook still puts it to sleep, unless a display, a keyboard and a mouse are connected as well.
set -u

FOLDER=${VOD_FOLDER:-$(cd "$(dirname "$0")/.." && pwd -P)}
EVERY=${VOD_EVERY:-20}
NAME=local.vod.keep-awake
HOME_DIR="$HOME/Library/Application Support/vod"
SCRIPT="$HOME_DIR/keep-awake.sh"
AGENT="$HOME/Library/LaunchAgents/$NAME.plist"
SERVICE="gui/$(id -u)/$NAME"

# macOS starts this with a short PATH that Docker is not in
PATH="$PATH:/usr/local/bin:/opt/homebrew/bin:$HOME/.docker/bin:/Applications/Docker.app/Contents/Resources/bin"

# Gives up after some seconds, as Docker can hang while it starts
docker_soon() { perl -e 'alarm shift; exec @ARGV or exit 127' 10 docker "$@"; }

# ask <path> [json]: what the API answers. Nothing when it is not there.
ask() {
  local api
  api=$(docker_soon ps -q --filter label=com.docker.compose.service=api --filter "label=com.docker.compose.project.working_dir=$FOLDER" 2>/dev/null | head -1)
  [ -n "$api" ] || return 1
  docker_soon exec -e "ASK=$1" -e "BODY=${2:-}" "$api" bun -e '
    const { ASK, BODY } = process.env;
    const sent = BODY ? { method: "POST", headers: { "Content-Type": "application/json" }, body: BODY } : {};
    console.log(await (await fetch("http://localhost:3000" + ASK, { ...sent, signal: AbortSignal.timeout(5000) })).text());
  ' 2>/dev/null
}

on_power() { pmset -g ps | head -1 | grep -q 'AC Power'; }

run() {
  local keeper='' wanted=false misses=0 power awake answer
  trap '[ -n "$keeper" ] && kill "$keeper" 2>/dev/null' EXIT
  trap 'exit 0' INT TERM
  while :; do
    if on_power; then power=true; else power=false; fi
    if [ -n "$keeper" ] && kill -0 "$keeper" 2>/dev/null; then awake=true; else awake=false; keeper=''; fi

    answer=$(ask /api/awake/report "{\"on_power\":$power,\"awake\":$awake}")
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
  case $FOLDER in *[\<\>\&]*) echo 'The name of the folder has < > or &, which macOS would misread.' >&2; exit 1 ;; esac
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
  <key>EnvironmentVariables</key><dict><key>VOD_FOLDER</key><string>$FOLDER</string></dict>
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
  echo "OpenVOD says: $(ask /api/awake || echo "no answer. Is it started from $FOLDER?")"
}

case ${1:-} in
  run | install | uninstall | status) "$1" ;;
  *) sed -n '2,13s/^# \{0,1\}//p' "$0"; exit 1 ;;
esac
