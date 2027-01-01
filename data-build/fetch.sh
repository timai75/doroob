cd "$(dirname "$0")"; mkdir -p raw
for t in segment connector water land land_use infrastructure place division division_area; do python3 extract.py $t > raw/$t.log 2>&1 & done; wait
for t in sea b; do python3 extract2.py $t & done; wait
