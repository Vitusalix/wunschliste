#!/bin/bash
# Boots an iPhone simulator, opens the app in its Safari and takes pictures. Says how long each part takes.
set -u
mkdir -p pictures
started=$SECONDS
note() { echo "[$((SECONDS - started)) s] $*" | tee -a pictures/times.txt; }

node --version
node iphone/serve.mjs &
server=$!
trap 'kill $server' EXIT

xcodebuild -version
read -r name id < <(xcrun simctl list devices available -j | python3 -c '
import json, re, sys
found = []
for runtime, devices in json.load(sys.stdin)["devices"].items():
    version = re.search(r"iOS-(\d+)-(\d+)", runtime)
    for d in devices:
        model = re.fullmatch(r"iPhone (\d+)", d["name"])
        if version and model:
            found.append((int(version[1]), int(version[2]), int(model[1]), d["name"].replace(" ", "_"), d["udid"], runtime))
best = max(found)
print(best[3], best[4])
print("chosen:", best[5], best[3], file=sys.stderr)')
[ -n "${id:-}" ] || { note "no iPhone found"; exit 1; }
note "boot $name"
xcrun simctl boot "$id"
xcrun simctl bootstatus "$id" | tail -2
note "booted"

shoot() { # name address
  note "open $1"
  xcrun simctl openurl "$id" "$2" || xcrun simctl openurl "$id" "$2"
  for _ in $(seq 1 120); do [ -f "pictures/$1.txt" ] && break; sleep 1; done
  sleep 3
  xcrun simctl io "$id" screenshot "pictures/$1.png"
  note "picture of $1"
  if [ -f "pictures/$1.txt" ]; then cat "pictures/$1.txt"; echo; grep -q '^done: true' "pictures/$1.txt"; else note "$1: the page did not report"; return 1; fi
}
B=http://127.0.0.1:8777/now/
shoot home "${B}?page=home&look=xmas&mode=light#/" || exit 1
shoot list "${B}?page=list&look=edel&mode=dark#/p/p2" || exit 1
shoot mine "${B}?page=mine&look=edel&mode=light#/me" || exit 1
shoot install "${B}?page=install&look=edel&mode=dark&install=pending#/" || exit 1
shoot chat "${B}?page=chat&look=edel&mode=dark#/p/p2/chat" || exit 1
shoot voice "${B}iphone/voice.html" || exit 1
note "done"
