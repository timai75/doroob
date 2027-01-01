import pyarrow.parquet as pq,shapely,json
def load(t,cols,d='sa'):
    x=pq.read_table(f'{d}/{t}.parquet',columns=cols+['geometry'])
    return [x[c].to_pylist() for c in cols]+[shapely.from_wkb(x['geometry'].to_numpy(zero_copy_only=False))]
def ar(n):
    if not n: return None
    c=dict(n['common'] or []) ; return (c.get('ar') or n['primary'] or None)
def en(n):
    if not n: return None
    return dict(n['common'] or []).get('en')
def feat(g,p,z0,z1=None,fid=None):
    t={'minzoom':z0}
    if z1 is not None:t['maxzoom']=z1
    return json.dumps({'type':'Feature','tippecanoe':t,'properties':{k:v for k,v in p.items() if v not in(None,'')},'geometry':None},ensure_ascii=False)[:-5]+shapely.to_geojson(g)+'}\n'
CLS={'motorway':'motorway','trunk':'trunk','primary':'primary','secondary':'secondary','tertiary':'tertiary','unclassified':'minor','residential':'street','living_street':'street','unknown':'street','service':'service','track':'track','path':'path','bridleway':'path'}
PAVED={'paved','paving_stones'}
def surf(c,rs):
    v=rs[0]['value'] if rs else None
    if v in PAVED: return 'p'
    if v in('unpaved','gravel','dirt'): return 'u'
    return 'u' if c in('track','path') else ''
