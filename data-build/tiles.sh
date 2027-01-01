cd "$(dirname "$0")"; export TIPPECANOE_MAX_THREADS=4; T=raw/tippecanoe-2.79.0/tippecanoe
$T -q -f -o out/map.mbtiles -Z4 -z12 -L road:tiles/roads.json -L rail:tiles/rail.json -L cover:tiles/cover.json -L zone:tiles/zones.json -L water:tiles/water.json -L wadi:tiles/wadi.json -L border:tiles/border.json -L mask:tiles/mask.json -L power:tiles/power.json -L place:tiles/place.json -L poi:tiles/poi.json \
 -r1 --drop-smallest-as-needed --maximum-tile-bytes=350000 --coalesce --reorder --hilbert --simplification=4 --simplification-at-maximum-zoom=1 2>&1
