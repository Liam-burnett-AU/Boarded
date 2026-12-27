#!/usr/bin/env bash
# Usage: get-regions.sh <folder>. Downloads each regional timetable into <folder>/<CODE>.
set -euo pipefail
out=$1
mkdir -p "$out"
for code in $(node -p "Object.keys(require('./regions.json')).join(' ')"); do
  # one region being unavailable must not stop the rest of the app publishing
  if curl -sSf --retry 3 --max-time 300 -o "$out/$code.zip" "https://gtfsrt.api.translink.com.au/GTFS/${code}_GTFS.zip" &&
    unzip -q "$out/$code.zip" -d "$out/$code"; then
    rm "$out/$code.zip"
  else
    rm -rf "${out:?}/$code" "$out/$code.zip"
    echo "::warning title=region missing::$code could not be downloaded"
  fi
done
