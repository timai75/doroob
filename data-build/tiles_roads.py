from common import *
Z={'motorway':4,'trunk':5,'primary':6,'secondary':7,'tertiary':8,'minor':9,'street':12,'service':12,'track':8,'path':11}
c,sub,rs,n,rt,fl,g=load('segment',['class','subclass','road_surface','names','routes','road_flags'])
g=shapely.set_precision(g,1e-6,mode='pointwise')
L=shapely.length(g)*105
k={}
with open('tiles/roads.json','w') as f, open('tiles/rail.json','w') as r:
    for i,cc in enumerate(c):
        if cc=='standard_gauge': r.write(feat(g[i],{},8));continue
        k=CLS.get(cc)
        if not k or sub[i] in('parking_aisle','driveway','alley'):continue
        z=Z[k]
        if sub[i]=='link': z=max(z+3,9)
        if k=='track' and L[i]<1.5: z=10
        if k=='minor' and L[i]<.3: z=11
        ref=next((x['ref'] for x in rt[i] or [] if x['ref']),None)
        f.write(feat(g[i],{'c':k,'s':surf(cc,rs[i]),'n':ar(n[i]),'ref':ref,'l':1 if sub[i]=='link' else None},z))
