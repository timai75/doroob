"""شبكة الملاحة: عقد/وصلات من مقاطع Overture مع ميول ورمال وتقاطعات أودية -> out/graph.bin (deflate-raw)"""
from common import *
import numpy as np,collections,math,zlib,struct,time,os
from PIL import Image
t0=time.time()
def log(*a):print(round(time.time()-t0),*a,flush=True)
c,sub,rs,n,rt,ac,cn,g=load('segment',['class','subclass','road_surface','names','routes','access_restrictions','connectors'])
CI={'motorway':0,'trunk':1,'primary':2,'secondary':3,'tertiary':4,'minor':5,'street':6,'service':7,'track':8}
L=shapely.length(g)*105; mid=shapely.get_coordinates(shapely.centroid(g))
cell=[(int(x*50),int(y*50)) for x,y in mid]
dens=collections.Counter()
for i,cc in enumerate(c):
    if CLS.get(cc)=='street': dens[cell[i]]+=1
log('loaded',len(c))
names={'':0};nid={};V=[];E=[] # E: u,v,cls,flags,name,ref,coords
def nm(s):
    s=s or '';return names.setdefault(s,len(names))
def node(k,p):
    j=nid.get(k)
    if j is None: j=nid[k]=len(V);V.append(p)
    return j
def used(k,i):
    if k is None or sub[i] in('parking_aisle','driveway','alley'): return False
    if k in('street','service'): return dens[cell[i]]<=25
    return True
for i,cc in enumerate(c):
    k=CLS.get(cc)
    if k not in CI or not used(k,i) or not cn[i] or len(cn[i])<2: continue
    one=0;priv=0
    for a in ac[i] or []:
        w=a['when'] or {}
        if a['access_type']=='denied':
            if w.get('heading')=='backward' and not w.get('mode'): one|=1
            elif w.get('heading')=='forward' and not w.get('mode'): one|=2
            elif not any(w.get(q) for q in('during','heading','using','recognized','mode','vehicle')): priv=1
    if one==3: priv=1;one=0
    s=surf(cc,rs[i]); s='p' if (s=='' and CI[k]<=4) else s
    fl=one|(4 if s=='u' else 0)|(8 if s=='' else 0)|(16 if priv else 0)|(32 if sub[i]=='link' else 0)
    xy=shapely.get_coordinates(g[i]); d=np.r_[0,np.cumsum(np.hypot(np.diff(xy[:,0])*np.cos(math.radians(xy[0,1])),np.diff(xy[:,1])))]
    if d[-1]==0: continue
    d/=d[-1]
    cs=sorted(((q['at'],q['connector_id']) for q in cn[i])); a=nm(ar(n[i])); r=nm(next((x['ref'] for x in rt[i] or [] if x['ref']),None))
    idx=[int(np.abs(d-at).argmin()) for at,_ in cs]
    for (i0,(_,k0)),(i1,(_,k1)) in zip(zip(idx,cs),zip(idx[1:],cs[1:])):
        if i1<=i0: 
            if k0!=k1 : i1=min(i0+1,len(xy)-1)
            if i1<=i0: continue
        E.append((node(k0,xy[i0]),node(k1,xy[i1]),CI[k],fl,a,r,xy[i0:i1+1]))
log('raw nodes',len(V),'edges',len(E),'names',len(names))
# دمج العقد الوسيطة
adj=[[] for _ in V]
for e,x in enumerate(E): adj[x[0]].append(e);adj[x[1]].append(e)
alive=bytearray(b'\1')*len(E)
E=list(E)
for v in range(len(V)):
    if len(adj[v])!=2: continue
    a,b=adj[v]
    if a==b: continue
    A,B=E[a],E[b]
    if A[2:3]+A[4:6]!=B[2:3]+B[4:6] or (A[3]&~3)!=(B[3]&~3) or len(A[6])+len(B[6])>2500: continue
    fa=A if A[1]==v else (A[1],A[0],A[2],(A[3]&~3)|((A[3]&1)<<1)|((A[3]&2)>>1),A[4],A[5],A[6][::-1])
    fb=B if B[0]==v else (B[1],B[0],B[2],(B[3]&~3)|((B[3]&1)<<1)|((B[3]&2)>>1),B[4],B[5],B[6][::-1])
    if fa[3]!=fb[3] or fa[0]==fb[1]: continue
    E[a]=(fa[0],fb[1],fa[2],fa[3],fa[4],fa[5],[fa[6],fb[6]] if False else np.concatenate([fa[6],fb[6][1:]]))
    alive[b]=0;adj[v]=[]
    w=fb[1];adj[w]=[a if q==b else q for q in adj[w]]
E=[x for x,k in zip(E,alive) if k and x[0]!=x[1]]
log('contracted',len(E))
# المكوّنات المتصلة: حذف الشظايا القصيرة
par=np.arange(len(V)).tolist()
def root(a):
    while par[a]!=a: par[a]=par[par[a]];a=par[a]
    return a
for x in E: par[root(x[0])]=root(x[1])
geo=shapely.linestrings(np.concatenate([x[6] for x in E]),indices=np.repeat(np.arange(len(E)),[len(x[6]) for x in E]))
km=collections.Counter()
def hav(p):
    p=np.radians(p);dy=np.diff(p[:,1]);dx=np.diff(p[:,0]);q=np.sin(dy/2)**2+np.cos(p[:-1,1])*np.cos(p[1:,1])*np.sin(dx/2)**2
    return 2*6371008.8*np.arcsin(np.sqrt(q))
LEN=np.array([hav(x[6]).sum() for x in E])
R=[root(x[0]) for x in E]
for r,l in zip(R,LEN): km[r]+=l/1000
main=km.most_common(1)[0]; log('components',len(km),'main km',round(main[1]),'total',round(sum(km.values())),'top',[round(v) for _,v in km.most_common(8)])
keep=[i for i in range(len(E)) if km[R[i]]>=2]
E=[E[i] for i in keep];LEN=LEN[keep];geo=geo[keep];COMP=np.array([0 if R[i]==main[0] else 1 for i in keep],'uint8')
log('kept',len(E),'km',round(LEN.sum()/1000),'track km main',round(sum(l for l,x,q in zip(LEN,E,COMP) if x[2]==8 and q==0)/1000),'track km all',round(sum(l for l,x in zip(LEN,E) if x[2]==8)/1000))
simp=shapely.simplify(geo,.00004)
def polys(t,cls,col='class'):
    k,q=load(t,[col]);return np.array([p for a,p in zip(k,q) if a in cls and shapely.get_dimensions(p)==2])
def hits(ps): 
    tr=shapely.STRtree(ps);return np.unique(tr.query(geo,predicate='intersects')[0])
FL=np.array([x[3] for x in E],'uint8')
FL[hits(polys('land_use',{'military','danger_area','range','airfield','base','training_area','barracks'}))]|=64
FL[hits(polys('land_use',{'nature_reserve','national_park'}))]|=128
log('zones')
sandp=shapely.make_valid(polys('land',{'sand','dune'}));tr=shapely.STRtree(sandp);qi,pi=tr.query(geo,predicate='intersects')
sl=np.zeros(len(E));np.add.at(sl,qi,shapely.length(shapely.intersection(geo[qi],sandp[pi])))
SAND=np.clip(np.round(100*sl/np.maximum(shapely.length(geo),1e-9)),0,100).astype('uint8');log('sand',(SAND>50).sum())
k,w=load('water',['class']);w=np.array([p for a,p in zip(k,w) if a in('river','stream') and shapely.get_dimensions(p)==1])
qi,_=shapely.STRtree(w).query(geo,predicate='crosses');WAD=np.minimum(255,np.bincount(qi,minlength=len(E))).astype('uint8');log('wadi',WAD.sum())
# ارتفاعات
cache={}
def tile(x,y):
    q=cache.get((x,y))
    if q is None:
        p=f'dem/10_{x}_{y}.webp'
        if os.path.exists(p): a=np.asarray(Image.open(p).convert('RGB')).astype(int);q=a[...,0]*256+a[...,1]-32768.
        else: q=np.zeros((256,256))
        cache[(x,y)]=q
    return q
def elev(p):
    X=(p[:,0]+180)/360*1024*256;Y=(1-np.arcsinh(np.tan(np.radians(p[:,1])))/math.pi)/2*1024*256
    xi=X.astype(int);yi=Y.astype(int);o=np.zeros(len(p));T=(xi>>8)*4096+(yi>>8)
    for t in np.unique(T):
        m=T==t;o[m]=tile(t//4096,t%4096)[yi[m]&255,xi[m]&255]
    return o
UP=np.zeros(len(E),'uint16');DN=np.zeros(len(E),'uint16');SL=np.zeros(len(E),'uint8')
cnt=np.maximum(2,(LEN/250).astype(int)+1);ix=np.repeat(np.arange(len(E)),cnt)
fr=np.concatenate([np.linspace(0,1,q) for q in cnt])
H=elev(shapely.get_coordinates(shapely.line_interpolate_point(geo[ix],fr,normalized=True)))
o=np.r_[0,np.cumsum(cnt)]
for e in range(len(E)):
    h=H[o[e]:o[e+1]]; r=h[0];u=d=0
    for z in h[1:].tolist():
        if z-r>6:u+=z-r;r=z
        elif r-z>6:d+=r-z;r=z
    UP[e]=min(u,65535);DN[e]=min(d,65535)
    if LEN[e]>200: SL[e]=min(60,abs(np.diff(h)).max()/(LEN[e]/(cnt[e]-1))*100)
log('elev')
# كتابة
rn={};
for x in E:
    for v in x[:2]:
        if v not in rn: rn[v]=len(rn)
NV=np.empty((len(rn),2));
for v,i in rn.items(): NV[i]=V[v]
order=np.lexsort((np.round(NV[:,0]*10),np.round(NV[:,1]*10)));inv=np.empty(len(order),int);inv[order]=np.arange(len(order));NV=NV[order]
us=[];ln={0:0};nl=['']
def rid(i):
    if i not in ln: ln[i]=len(nl);nl.append(allnames[i])
    return ln[i]
allnames=list(names)
U=np.array([inv[rn[x[0]]] for x in E],'uint32');W=np.array([inv[rn[x[1]]] for x in E],'uint32')
eo=np.argsort(U,kind='stable')
NM=np.array([rid(E[i][4]) for i in eo],'uint32');RF=np.array([rid(E[i][5]) for i in eo],'uint32')
buf=bytearray();pc_=[]
for i in eo: # نقاط داخلية فقط، فروق متعرجة varint
    p=np.round(shapely.get_coordinates(simp[i])*1e5).astype(int);pc_.append(len(p)-2)
    q=np.diff(np.vstack([np.round(NV[U[i]]*1e5).astype(int)[None],p[1:-1]]),axis=0).ravel()
    for v in ((q<<1)^(q>>63)).tolist():
        while v>127: buf.append(v&127|128);v>>=7
        buf.append(v)
buf+=bytes(-len(buf)%4)
cols=[('nx',np.round(NV[:,0]*1e5).astype('int32')),('ny',np.round(NV[:,1]*1e5).astype('int32')),('u',U[eo]),('v',W[eo]),('len',np.round(LEN[eo]*10).astype('uint32')),('name',NM),('ref',RF),('up',UP[eo]),('dn',DN[eo]),('pc',np.array(pc_,'uint16')),
('cls',np.array([E[i][2] for i in eo],'uint8')),('fl',FL[eo]),('sand',SAND[eo]),('wadi',WAD[eo]),('slope',SL[eo]),('comp',COMP[eo]),('geom',np.frombuffer(bytes(buf),'uint8'))]
head={'n':len(NV),'m':len(E),'names':nl,'cols':[]};body=b''
for k,a in cols:
    b=a.tobytes();b+=bytes(-len(b)%4);head['cols'].append([k,a.dtype.name,len(a),len(body)]);body+=b
h=json.dumps(head,ensure_ascii=False).encode();h+=b' '*(-len(h)%4)
raw=struct.pack('<I',len(h))+h+body
z=zlib.compressobj(9,zlib.DEFLATED,-15);z=z.compress(raw)+z.flush();open('out/graph.bin','wb').write(z)
log('nodes',len(NV),'edges',len(E),'pts',sum(pc_),'raw',len(raw)/1e6,'z',len(z)/1e6)
