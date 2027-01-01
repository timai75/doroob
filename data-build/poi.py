"""فهرس البحث + طبقة المعالم. ينتج out/search.json وtiles/poi.json وtiles/place.json"""
from common import *
import re,os,collections
os.makedirs('out',exist_ok=True)
sa=shapely.from_wkb(open('sa/country.wkb','rb').read());shapely.prepare(sa)
rows=[] # [name, kind, lon, lat, rank, en]
regs=[(ar(n),g) for s,ct,c,n,g in zip(*load('division_area',['subtype','country','class','names'],'raw')) if s=='region' and ct=='SA' and c=='land']
print([r[0] for r in regs])
rtree=shapely.STRtree([r[1] for r in regs])
def add(n,k,p,rank,e=None):
    n=re.sub(r'\s+',' ',n).strip()
    if k=='camp' and n.lower() in('camp','wadi','camping','campsite','tent'): n='موقع تخييم'
    if 1<len(n)<70: rows.append([n,k,p.x,p.y,rank,e if e and e!=n else None])
s,c,n,pop,g=load('division',['subtype','class','names','population']);ct=pq.read_table('sa/division.parquet',columns=['country'])['country'].to_pylist()
for i in range(len(s)):
    if s[i]=='locality' and ct[i]=='SA' and ar(n[i]):
        k={'city':'city','town':'town','village':'village','hamlet':'hamlet'}.get(c[i])
        if k: add(ar(n[i]),k,g[i],{'city':95,'town':80,'village':55,'hamlet':40}[k]+min(4,(pop[i] or 0)/1e6),en(n[i]))
M={'peak':'peak','volcano':'peak','hill':'peak','mountain_range':'peak','valley':'wadi','dune':'dune','sand':'dune','cave_entrance':'cave','island':'island','plateau':'peak','desert':'dune','volcanic_caldera_rim':'crater','meteor_crater':'crater','beach':'beach','ridge':'peak','cliff':'viewpoint','scrub':'rawdah'}
c,n,el,g=load('land',['class','names','elevation'])
for i,k in enumerate(c):
    nm=ar(n[i])
    if nm and k in M:
        a=shapely.area(g[i]);p=shapely.point_on_surface(g[i]);add(nm,M[k],p,{'peak':35,'wadi':38,'dune':42,'cave':40,'rawdah':36}.get(M[k],38)+min(20,a*200),en(n[i]))
M={'spring':'water','hot_spring':'water','reservoir':'water','lake':'water','pond':'water','waterfall':'water','water':'water','lagoon':'water'}
c,n,g=load('water',['class','names']);W=collections.defaultdict(list)
for i,k in enumerate(c):
    nm=ar(n[i])
    if nm and k in M: add(nm,'water',shapely.point_on_surface(g[i]),34,en(n[i]))
    elif nm and k in('river','stream') and g[i].geom_type=='LineString': W[nm].append(g[i])
for nm,gs in W.items(): # ضم مقاطع الوادي الواحد المتقاربة
    left=gs
    tr=shapely.STRtree(gs);par=list(range(len(gs)))
    def root(a):
        while par[a]!=a: par[a]=par[par[a]];a=par[a]
        return a
    for a,b in zip(*tr.query(gs,predicate='dwithin',distance=.05)): par[root(a)]=root(b)
    G=collections.defaultdict(list)
    for a in range(len(gs)): G[root(a)].append(gs[a])
    for v in G.values():
        L=sum(x.length for x in v)*105; big=max(v,key=lambda x:x.length)
        add(nm if re.search('وادي|شعيب|سيل|شعب|تلعة|فيضة|رافد',nm) else 'وادي '+nm if not re.search('[A-Za-z]',nm) else nm,'wadi',big.interpolate(.5,normalized=True),30+min(35,L/6))
c,n,g=load('infrastructure',['class','names'])
M={'dam':'dam','viewpoint':'viewpoint','drinking_water':'water','water_tower':'water','airport':'airport','border_control':'border','camp_site':'camp','picnic_site':'camp','toilets':None}
for i,k in enumerate(c):
    if M.get(k):
        nm=ar(n[i]) or {'dam':'سد','drinking_water':'ماء شرب','viewpoint':'مطل','water_tower':'خزان ماء'}.get(k)
        if nm: add(nm,M[k],shapely.point_on_surface(g[i]),30 if ar(n[i]) else 5,en(n[i]))
c,s,n,g=load('land_use',['class','subtype','names'])
for i,k in enumerate(c):
    t={'camp_site':'camp','caravan_site':'camp','nature_reserve':'reserve','national_park':'reserve','hospital':'hospital','picnic_site':'camp'}.get(k)
    if t=='camp' or (t and ar(n[i])): add(ar(n[i]) or 'موقع تخييم',t,shapely.point_on_surface(g[i]),36,en(n[i]))
M={'gas_station':'fuel','fueling_station':'fuel','hospital':'hospital','emergency_department':'hospital','historic_site':'heritage','campground':'camp','rv_park':'camp','mountain':'peak','automotive_service':'repair','police_station':'police','beach':'beach','museum':'heritage','resort':'lodging','hotel':'lodging','recreational_trail_or_path':'trail','park':None,'farm':None,'muslim_place_of_worship':'mosque','lodging':'lodging','private_lodging':'lodging','tire_dealer_and_repair':'repair','grocery_store':'shop','convenience_store':'shop','food_and_beverage_store':'shop'}
b,n,cf,g=load('place',['basic_category','names','confidence'])
drop=0
for i,k in enumerate(b):
    t=M.get(k);nm=ar(n[i])
    if not t or not nm: continue
    if cf[i]<(.75 if t in('fuel','hospital') else .82 if t in('repair','police','lodging','mosque','shop') else .6): drop+=1;continue
    add(nm,t,g[i],{'fuel':32,'hospital':34,'heritage':33}.get(t,22),en(n[i]))
print('dropped low confidence',drop)
# إزالة التكرار: نفس الاسم والنوع ضمن ~1.5 كم
norm=lambda t:re.sub('[إأآ]','ا',re.sub('[ًٌٍَُِّْـ]','',t)).replace('ة','ه').replace('ى','ي').lower()
rows.sort(key=lambda r:-r[4]);seen=collections.defaultdict(list);out=[]
pts=shapely.points([[r[2],r[3]] for r in rows]);inside=shapely.intersects(sa.buffer(.01),pts)
qi,ri=rtree.query(pts,predicate='intersects');reg=dict(zip(qi.tolist(),ri.tolist()))
for i,r in enumerate(rows):
    if not inside[i]: continue
    key=(norm(r[0]),r[1])
    if any(abs(r[2]-x)<.015 and abs(r[3]-y)<.015 for x,y in seen[key]): continue
    seen[key].append((r[2],r[3])); out.append([r[0],r[1],round(r[2],5),round(r[3],5),round(r[4]),reg.get(i,-1),r[5]] )
for r in out:
    if r[-1] is None: r.pop()
regn=[r[0].replace('المنطقة ','').replace('منطقة ','').strip() for r in regs]
json.dump(regn,open('out/regions.json','w'),ensure_ascii=False)
open('out/search.json','w').write('[\n'+',\n'.join(json.dumps(r,ensure_ascii=False,separators=(',',':')) for r in out)+'\n]')
print(len(out),collections.Counter(r[1] for r in out),os.path.getsize('out/search.json')/1e6)
Z={'city':4,'town':7,'village':9,'hamlet':10,'peak':10,'wadi':10,'dune':8,'cave':9,'rawdah':10,'crater':8,'island':9,'beach':10,'viewpoint':10,'water':10,'dam':10,'airport':8,'border':7,'camp':9,'reserve':7,'fuel':9,'hospital':10,'heritage':10,'repair':12,'police':11,'lodging':12,'trail':10,'mosque':12,'shop':12}
with open('tiles/place.json','w') as f,open('tiles/poi.json','w') as q:
    for i,r in enumerate(out):
        if r[1]=='wadi': continue
        pl=r[1] in('city','town','village','hamlet')
        z=Z[r[1]]
        if r[1]=='dune' and r[4]>50: z=5
        (f if pl else q).write(feat(shapely.Point(r[2],r[3]),{'k':r[1],'n':r[0],'r':r[4]},z))
