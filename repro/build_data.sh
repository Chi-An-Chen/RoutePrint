#!/bin/sh
# Run on the host before starting Routeprint. Use --refresh to replace cached inputs.
set -eu
cd "$(dirname "$0")/.."
case "$*" in
  ''|--refresh) ;;
  *) echo 'Usage: sh repro/build_data.sh [--refresh]' >&2; exit 2 ;;
esac

if ! command -v curl >/dev/null 2>&1; then
  echo 'Install curl before downloading the city data.' >&2
  exit 1
fi
if [ ! -x .venv/bin/python ]; then
  if [ -z "${PYTHON:-}" ]; then
    if command -v python3.12 >/dev/null 2>&1; then PYTHON=python3.12; else PYTHON=python3; fi
  fi
  "$PYTHON" -m venv .venv
fi
py=.venv/bin/python
"$py" - <<'PY'
import sqlite3
import sys
if sys.version_info < (3, 11):
    raise SystemExit("Use Python 3.11 or later (recommended 3.12).")
sqlite3.connect(":memory:").execute("CREATE VIRTUAL TABLE test USING rtree(id,xmin,xmax,ymin,ymax)")
PY
"$py" -m pip install --disable-pip-version-check 'osmium>=4.0,<5' 'shapely>=2.0,<3' 'pyshp>=2.3,<4' 'pyproj>=3.6,<4'

mkdir -p .cache
pbf=.cache/taiwan.osm.pbf
source_url=https://download.geofabrik.de/asia/taiwan-latest.osm.pbf
download() {
  curl --fail --location --silent --show-error --proto '=https' --retry 3 \
    --connect-timeout 30 --max-time 1800 --output "$2" "$1"
}
verify() {
  "$py" - "$1" "$2" <<'PY'
import hashlib
from pathlib import Path
import sys
source, manifest = map(Path, sys.argv[1:])
expected = manifest.read_text(encoding="ascii").split()[0].lower()
with source.open("rb") as stream:
    actual = hashlib.file_digest(stream, "md5").hexdigest()
if actual != expected:
    raise SystemExit("Geofabrik MD5 mismatch. Retry with --refresh to obtain a matching snapshot.")
print("Taiwan OSM PBF verified:", actual)
PY
}

if [ "${1:-}" = --refresh ] || [ ! -s "$pbf" ] || [ ! -s "$pbf.md5" ]; then
  echo 'Downloading the Taiwan OSM extract from Geofabrik…'
  download "$source_url.md5" "$pbf.md5.part"
  download "$source_url" "$pbf.part"
  verify "$pbf.part" "$pbf.md5.part"
  mv "$pbf.part" "$pbf"
  mv "$pbf.md5.part" "$pbf.md5"
else
  verify "$pbf" "$pbf.md5"
fi

"$py" repro/build_civic.py "$@"
"$py" repro/build_city.py "$pbf" city/districts.json city/osm.sqlite
"$py" -m host.city
echo 'City data is ready. Restart any running Routeprint host to reload the graph.'
