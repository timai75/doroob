"""يقص كل الطبقات على حدود المملكة (مع هامش ~3 كم) ويحفظها في sa/"""
import pyarrow.parquet as pq,pyarrow.compute as pc,shapely,numpy as np,os,sys
os.makedirs('sa',exist_ok=True)
a=pq.read_table('raw/division_area.parquet',columns=['country','subtype','class','geometry'],filters=[('country','=','SA'),('subtype','=','country')])
print(a['class'].to_pylist())
g=shapely.union_all(shapely.from_wkb(a['geometry'].to_numpy(zero_copy_only=False)))
open('sa/country.wkb','wb').write(shapely.to_wkb(g))
b=g.simplify(.005).buffer(.03); shapely.prepare(b)
open('sa/clip.wkb','wb').write(shapely.to_wkb(b))
for t in ['segment','water','land','land_use','infrastructure','place','division']:
    f=pq.ParquetFile(f'raw/{t}.parquet');w=None;n=0
    drop=[c for c in f.schema_arrow.names if c.startswith('__')]
    cols=[c for c in f.schema_arrow.names if c not in drop]
    for rb in f.iter_batches(200000,columns=cols):
        x=shapely.from_wkb(rb['geometry'].to_numpy(zero_copy_only=False))
        m=shapely.intersects(b,x); rb=rb.filter(__import__('pyarrow').array(m))
        w=w or pq.ParquetWriter(f'sa/{t}.parquet',rb.schema); w.write_batch(rb);n+=rb.num_rows
    w.close();print(t,n,flush=True)
