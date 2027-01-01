"""يجمع البلاطات في حزم قابلة للتنزيل: app/packs/*.bin + app/data/manifest.json"""
import sqlite3,zlib,struct,os,json,collections,glob,math,shutil
from common import load,ar
O='../app/packs';shutil.rmtree(O,ignore_errors=True);os.makedirs(O)
P=collections.defaultdict(list)
def key(k,z,x,y):
    if z<=7: return f'{k}-0'
    if z<=9: return f'{k}-6-{x>>(z-6)}-{y>>(z-6)}'
    p=7
    return f'{k}-{p}-{x>>(z-p)}-{y>>(z-p)}'
def lon(x,z):return x/2**z*360-180
def lat(y,z):return math.degrees(math.atan(math.sinh(math.pi*(1-2*y/2**z))))
db=sqlite3.connect('out/map.mbtiles')
for z,x,y,d in db.execute('select zoom_level,tile_column,tile_row,tile_data from tiles'):
    y=2**z-1-y;w=(18,2,72,44) if z<=7 else (33.5,15.5,56.5,33)
    if not(lon(x+1,z)>w[0] and lon(x,z)<w[2] and lat(y,z)>w[1] and lat(y+1,z)<w[3]): continue # المحيط يمتد حول العالم
    c=zlib.compressobj(9,zlib.DEFLATED,-15);P[key('m',z,x,y)].append((z,x,y,c.compress(zlib.decompress(d,47))+c.flush()))
for f in glob.glob('dem/*.webp'):
    z,x,y=map(int,os.path.basename(f)[:-5].split('_'));P[key('d',z,x,y)].append((z,x,y,open(f,'rb').read()))
man={}
for k,ts in P.items():
    ts.sort();off=4+20*len(ts);h=struct.pack('<I',len(ts));b=b''
    for z,x,y,d in ts: h+=struct.pack('<5I',z,x,y,off+len(b),len(d));b+=d
    open(f'{O}/{k}.bin','wb').write(h+b);q=k.split('-')
    man[k]=[len(h+b)]+([] if len(q)==2 else [round(v,3) for v in(lambda z,x,y:(lon(x,z),lat(y+1,z),lon(x+1,z),lat(y,z)))(*map(int,q[1:]))])
s,ct,c,n,g=load('division_area',['subtype','country','class','names'],'raw')
R=[{'name':ar(n[i]).replace('المنطقة ','').replace('منطقة ','').strip(),'bbox':[round(v,2) for v in g[i].bounds]} for i in range(len(s)) if s[i]=='region' and ct[i]=='SA' and c[i]=='land']
for f in('graph.bin','search.json','regions.json'): shutil.copy('out/'+f,'../app/data/'+f)
json.dump({'packs':man,'regions':R,'graph':os.path.getsize('out/graph.bin')},open('../app/data/manifest.json','w'),ensure_ascii=False,separators=(',',':'))
for k in 'md': v=[a[0] for q,a in man.items() if q[0]==k];print(k,len(v),round(sum(v)/1e6,1),'max',max(v)/1e6, 'base',man[k+'-0'][0]/1e6)
