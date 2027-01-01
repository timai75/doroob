"""المحيط الأوسع والحدود السياسية (برية فقط)"""
from overturemaps import core
import pyarrow.parquet as pq,pyarrow.compute as pc,sys
R='2026-12-16.0'
def get(t,bb,f,o):
    r=core.record_batch_reader(t,bb,release=R,stac=False);n=0
    with pq.ParquetWriter(o,r.schema) as w:
        for b in r:
            b=b.filter(f(b))
            if b.num_rows:w.write_batch(b);n+=b.num_rows
    print(t,n)
if sys.argv[1]=='sea': get('water',(20,5,70,42),lambda b:pc.equal(b['class'],'ocean'),'raw/ocean.parquet')
else: get('division_boundary',(24,9,64,40),lambda b:pc.is_in(b['subtype'],value_set=__import__('pyarrow').array(['country','region'])),'raw/bound.parquet')
