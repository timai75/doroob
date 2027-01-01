from common import *
clip=shapely.from_wkb(open('sa/clip.wkb','rb').read())
def z_for(a,lo): # حسب المساحة بالدرجات المربعة
    return max(lo,4 if a>.05 else 6 if a>.005 else 8 if a>.0005 else 10 if a>.00002 else 12)
def poly(g): return shapely.get_dimensions(g)==2
def write(path,layerrows):
    with open(path,'w') as f:
        for r in layerrows: f.write(r)
# غطاء الأرض
def cover():
    M={'sand':'sand','dune':'sand','scrub':'scrub','grassland':'scrub','heath':'scrub','wood':'wood','forest':'wood','wetland':'wetland','bare_rock':'rock','scree':'rock','beach':'sand'}
    c,n,g=load('land',['class','names']);A=shapely.area(g)
    for i,k in enumerate(c):
        if k in M and poly(g[i]): yield feat(g[i],{'k':M[k]},z_for(A[i],4))
    M={'farmland':'farm','orchard':'farm','farmyard':'farm','residential':'town','industrial':'industry','commercial':'town','retail':'town','park':'park','garden':'park','quarry':'industry'}
    c,n,g=load('land_use',['class','names']);A=shapely.area(g)
    for i,k in enumerate(c):
        if k in M and poly(g[i]): yield feat(g[i],{'k':M[k]},z_for(A[i],5))
def zones():
    M={'military':'military','danger_area':'military','nature_reserve':'reserve','national_park':'reserve','protected':'reserve'}
    c,s,n,g=load('land_use',['class','subtype','names']);A=shapely.area(g)
    for i,k in enumerate(c):
        t=M.get(k) or ('reserve' if s[i]=='protected' else None)
        if t and poly(g[i]):
            yield feat(g[i],{'k':t,'n':ar(n[i])},z_for(A[i],5))
def water():
    _,g=load('ocean',['class'],'raw')
    for q in g: yield feat(q,{'k':'sea'},4)
    c,n,g=load('water',['class','names'],'raw');A=shapely.area(g);shapely.prepare(clip);I=shapely.intersects(clip,g)
    for i,k in enumerate(c):
        if k=='ocean': continue
        elif poly(g[i]) and I[i] and k not in('swimming_pool','bay','cape','shoal','strait','sea'): yield feat(g[i],{'k':'water','n':ar(n[i])},z_for(A[i],5))
def wadi():
    c,n,g=load('water',['class','names']);L=shapely.length(g)*105
    for i,k in enumerate(c):
        if k in('river','stream') and shapely.get_dimensions(g[i])==1:
            nm=ar(n[i]); z=(7 if L[i]>25 else 9) if k=='river' else 11
            yield feat(g[i],{'k':k,'n':nm},z)
def border():
    s,c,ct,g=load('bound',['subtype','class','country'],'raw');near=clip.boundary
    for i in range(len(s)):
        if c[i]!='land':continue
        if s[i]=='country': yield feat(g[i],{'k':'country','sa':1 if g[i].distance(near)<.06 and clip.buffer(.02).covers(g[i].simplify(.01)) else None},4)
        elif clip.covers(g[i].simplify(.01)): yield feat(g[i],{'k':'region'},5)
def mask(): # ما خارج المملكة
    yield feat(shapely.box(15,0,75,45).difference(clip.simplify(.004)),{'k':'out'},4)
def power():
    c,g=load('infrastructure',['class'])
    for i,k in enumerate(c):
        if k in('power_line',) and shapely.get_dimensions(g[i])==1: yield feat(g[i],{'k':'power'},11)
        elif k=='pipeline' and shapely.get_dimensions(g[i])==1: yield feat(g[i],{'k':'pipe'},11)
import sys
for n in ['cover','zones','water','wadi','border','power','mask']: write(f'tiles/{n}.json',globals()[n]());print(n,flush=True)
