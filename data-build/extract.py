"""يستخرج بيانات السعودية من Overture Maps (المبنية على OpenStreetMap) إلى raw/"""
import sys,os
from overturemaps import core
import pyarrow.parquet as pq
BBOX=(34.4,16.2,55.8,32.3)
t=sys.argv[1]
r=core.record_batch_reader(t,BBOX,release='2026-12-16.0',stac=False)
n=0
with pq.ParquetWriter(f'raw/{t}.part',r.schema) as w:
    for b in r:
        if b.num_rows: w.write_batch(b);n+=b.num_rows
os.rename(f'raw/{t}.part',f'raw/{t}.parquet');print(t,n,flush=True)
