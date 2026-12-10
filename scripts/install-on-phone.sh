#!/bin/bash
# Builds Strain and installs it on your paired iPhone over Wi-Fi (or cable). Shows a Mac notification when done.
#
#   scripts/install-on-phone.sh                  build and install now
#   scripts/install-on-phone.sh --weekly-on      also reinstall every Sunday at 12:00 (free signing expires after 7 days)
#   scripts/install-on-phone.sh --weekly-off     remove the weekly job
#
# Picks the first paired physical iPhone. Set STRAIN_DEVICE to a name or identifier to choose another.
# Log: .tmp/install-on-phone.log
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
LABEL="local.strain.reinstall"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"

notify() { osascript -e "display notification \"$1\" with title \"Strain\"" >/dev/null 2>&1 || true; }

case "${1:-}" in
  --weekly-on)
    mkdir -p "$HOME/Library/LaunchAgents" "$ROOT/.tmp"
    cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>$ROOT/scripts/install-on-phone.sh</string></array>
  <key>StartCalendarInterval</key><dict><key>Weekday</key><integer>0</integer><key>Hour</key><integer>12</integer><key>Minute</key><integer>0</integer></dict>
  <key>StandardOutPath</key><string>$ROOT/.tmp/install-on-phone.log</string>
  <key>StandardErrorPath</key><string>$ROOT/.tmp/install-on-phone.log</string>
</dict></plist>
EOF
    launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
    launchctl bootstrap "gui/$(id -u)" "$PLIST"
    echo "Weekly reinstall is on (Sundays 12:00; runs at next wake if the Mac was asleep)."
    exit 0 ;;
  --weekly-off)
    launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
    rm -f "$PLIST"
    echo "Weekly reinstall is off."
    exit 0 ;;
  "") ;;
  *) echo "Unknown option: $1" >&2; exit 2 ;;
esac

# One run at a time: a run started while another is going just skips.
LOCK="$ROOT/.tmp/install.lock"
mkdir -p "$ROOT/.tmp"
if ! mkdir "$LOCK" 2>/dev/null; then echo "An install is already running."; exit 0; fi
trap 'rmdir "$LOCK"' EXIT

echo "== $(date) =="
DEVJSON="$ROOT/.tmp/devices.json"
xcrun devicectl list devices --json-output "$DEVJSON" >/dev/null
DEVICE="$(python3 -I - "$DEVJSON" "${STRAIN_DEVICE:-}" <<'PY'
import json, sys
devices = json.load(open(sys.argv[1]))["result"]["devices"]
want = sys.argv[2]
for d in devices:
    hw, conn = d.get("hardwareProperties", {}), d.get("connectionProperties", {})
    name = d.get("deviceProperties", {}).get("name", "")
    if hw.get("reality") != "physical" or hw.get("platform") != "iOS" or conn.get("pairingState") != "paired":
        continue
    if want and want not in (name, d["identifier"], hw.get("udid")):
        continue
    print(d["identifier"]); break
PY
)"
if [ -z "$DEVICE" ]; then
  echo "No paired iPhone found. Pair it once in Xcode (Window > Devices and Simulators)."
  notify "Install failed: no paired iPhone found."
  exit 1
fi

cd "$ROOT"
if ! xcodebuild -project Strain.xcodeproj -scheme Strain -configuration Debug -destination 'generic/platform=iOS' \
     -derivedDataPath build -allowProvisioningUpdates -quiet build; then
  notify "Build failed. See .tmp/install-on-phone.log"
  exit 1
fi
if ! xcrun devicectl device install app --device "$DEVICE" build/Build/Products/Debug-iphoneos/Strain.app; then
  notify "Install failed. Is the iPhone unlocked and on the same Wi-Fi?"
  exit 1
fi
echo "Installed."
notify "New version installed on your iPhone."
