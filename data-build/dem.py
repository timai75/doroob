"""نموذج الارتفاعات: Terrarium (AWS Open Data) -> WebP بلا فقد، مقرّب إلى متر"""
import urllib.request,math,io,os,numpy as np,shapely,time
from PIL import Image
from concurrent.futures import ThreadPoolExecutor
b=shapely.from_wkb(open('sa/clip.wkb','rb').read()).buffer(.05);shapely.prepare(b)
os.makedirs('dem',exist_ok=True)
def lat(y,z): return math.degrees(math.atan(math.sinh(math.pi*(1-2*y/2**z))))
def box(z,x,y): n=2**z; return shapely.box(x/n*360-180,lat(y+1,z),(x+1)/n*360-180,lat(y,z))
T=[(z,x,y) for z in range(4,11) for x in range(int((34.3+180)/360*2**z),int((55.9+180)/360*2**z)+1) for y in range(2**z) if lat(y,z)>16 and lat(y+1,z)<32.5 and b.intersects(box(z,x,y))]
def f(t):
    p='dem/%d_%d_%d.webp'%t
    if os.path.exists(p): return 0
    for k in range(5):
        try: d=urllib.request.urlopen('https://s3.amazonaws.com/elevation-tiles-prod/terrarium/%d/%d/%d.png'%t,timeout=30).read();break
        except Exception as e:
            if k==4: raise
            time.sleep(1+k)
    a=np.asarray(Image.open(io.BytesIO(d)).convert('RGB')).astype(int)
    h=np.maximum(0,np.round(a[...,0]*256+a[...,1]+a[...,2]/256-32768)).astype(int)+32768
    o=np.stack([h>>8,h&255,h*0],-1).astype('uint8')
    Image.fromarray(o).save(p,lossless=True,quality=90,method=4)
print(len(T),flush=True)
with ThreadPoolExecutor(24) as e: list(e.map(f,T))
print('done',sum(os.path.getsize('dem/'+x) for x in os.listdir('dem'))/1e6)
