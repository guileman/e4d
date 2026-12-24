import json,numpy as np,cv2,tifffile
from scipy import ndimage as nd
from pyproj import Transformer
R='/home/claude/modelos3d/models/'; T=Transformer.from_crs(4326,32720,always_xy=True)
S='/home/claude/modelos3d/assets/portada/'; import os; os.makedirs(S,exist_ok=True)
N=512; meta={}
# recorte cuadrado (centro en px de 4096, lado en m)
for k,n in [('frigorifico-rn11','a'),('escombros-loma-verde','b')]:
    m=json.load(open(k+'.json')); l=m['l']; bb=m['bb']
    with tifffile.TiffFile(f'{R}{k}/ortofoto-{k}.tif') as t:
        p=t.pages[0]; s=p.tags['ModelPixelScaleTag'].value; tp=p.tags['ModelTiepointTag'].value; o=p.asarray()[...,:3]
    res=l/2048
    o=cv2.resize(o,(round(o.shape[1]*s[0]/res),round(o.shape[0]*s[1]/res)),interpolation=cv2.INTER_AREA)
    img=cv2.imread(k+'.png',cv2.IMREAD_UNCHANGED); r=cv2.resize(img,(2048,2048),interpolation=cv2.INTER_AREA)
    H,W=o.shape[:2]; c=o[int(H*.3):int(H*.7),int(W*.3):int(W*.7)]
    q=cv2.matchTemplate(cv2.cvtColor(r[...,:3],cv2.COLOR_BGR2GRAY),cv2.cvtColor(c,cv2.COLOR_RGB2GRAY),cv2.TM_CCOEFF_NORMED)
    _,mx,_,loc=cv2.minMaxLoc(q); px0=loc[0]-int(W*.3); py0=loc[1]-int(H*.3)
    # px0 en metros del modelo -> este de la ortofoto
    x0=m['cx']-l/2+px0*res; z0=m['cz']-l/2+py0*res
    ox=tp[3]-x0; on=tp[4]+z0; print(k,'corr',mx,'offset',ox,on)
    h=np.load(k+'.npy'); a=h[...,1]>0.5; y=np.where(a,h[...,0],np.nan).astype(np.float32)
    g=json.load(open(f'{R}{k}/gcp.geojson')); G=[(f['properties']['id'],*T.transform(*f['geometry']['coordinates'][:2])) for f in g['features']]
    # recorte
    if n=='a': cx,cz,L=m['cx'],m['cz'],l*1.0
    else:
        vol=json.load(open(R+k+'/volumen.geojson')); P=np.array([T.transform(*x[:2]) for x in vol['features'][0]['geometry']['coordinates'][0]])
        cx=(P[:,0].min()+P[:,0].max())/2-ox+4; cz=on-(P[:,1].min()+P[:,1].max())/2-6; L=100
    u0=((cx-L/2)-(m['cx']-l/2))/l; v0=((cz-L/2)-(m['cz']-l/2))/l; f=L/l
    def crop(im,out,inter,bv):
        sz=im.shape[0]; M=np.array([[f*sz/out,0,u0*sz+f*sz/out/2-.5],[0,f*sz/out,v0*sz+f*sz/out/2-.5]])
        return cv2.warpAffine(im,M,(out,out),flags=inter|cv2.WARP_INVERSE_MAP,borderValue=bv)
    # máscara: componente principal, sin faldones
    base=np.nanpercentile(y,20); ok=a&(y>base-(9 if n=='a' else 5))
    ok=nd.binary_opening(ok,iterations=4)
    lab,c_=nd.label(ok); ok=lab==1+np.argmax(nd.sum(ok,lab,range(1,c_+1)))
    ok=nd.binary_closing(np.pad(ok,30),iterations=20)[30:-30,30:-30]; ok=nd.binary_fill_holes(ok); ok=nd.binary_erosion(ok,iterations=3)
    y2=np.where(a&(y>base-9),y,np.nan); idx=nd.distance_transform_edt(np.isnan(y2),return_distances=False,return_indices=True); y2=y2[tuple(idx)]
    y2=cv2.medianBlur(y2.astype(np.float32),5)
    yy=crop(y2,N,cv2.INTER_LINEAR,float(base)); mm=crop(ok.astype(np.float32),N,cv2.INTER_LINEAR,0)>.5
    lab,c_=nd.label(mm); mm=lab==1+np.argmax(nd.sum(mm,lab,range(1,c_+1)))
    lo=np.percentile(yy[mm],.3); hi=yy[mm].max(); yy=np.clip(yy,lo,hi); q=np.round((yy-lo)/(hi-lo)*4095).astype(int)
    mk=np.where(mm,128,0).astype(np.uint8)
    if n=='b':
        pol=np.stack([((P[:,0]-ox)-cx+L/2)/L*N,((on-P[:,1])-cz+L/2)/L*N],1); z=np.zeros((N,N),np.uint8); cv2.fillPoly(z,[np.round(pol*16).astype(np.int32)],1,shift=4); mk[(z>0)&mm]=255
        meta['pol']=[[round(float(x)/N,4),round(float(w)/N,4)] for x,w in pol[:-1]]
    out=np.zeros((N,N,3),np.uint8); out[...,2]=q>>4; out[...,1]=(q&15)<<4; out[...,0]=mk
    cv2.imwrite(S+f'alt-{n}.png',out,[cv2.IMWRITE_PNG_COMPRESSION,9])
    # color: rellenar huecos con vecino
    col=img[...,:3]; al=img[...,3]>200
    idx=nd.distance_transform_edt(~al,return_distances=False,return_indices=True); col=col[tuple(idx)]
    for sz,sf in ((2048,''),(1024,'-m')):
        cc=crop(cv2.GaussianBlur(col,(0,0),.6) if n=='a' else col,sz,cv2.INTER_AREA if 0 else cv2.INTER_LINEAR,(20,20,20))
        big=cv2.resize(nd.binary_dilation(mm,iterations=4).astype(np.uint8),(sz,sz),interpolation=cv2.INTER_NEAREST); cc[big==0]=(40,40,40)
        cv2.imwrite(S+f'foto-{n}{sf}.webp',cc,[cv2.IMWRITE_WEBP_QUALITY,74])
        if sz==1024: v=cc.copy()
    if n=='a': meta['gcp']=[[i,round(((E-ox)-cx+L/2)/L,4),round(((on-No)-cz+L/2)/L,4)] for i,E,No in G]
    for i,E,No in G: cv2.circle(v,(int(((E-ox)-cx+L/2)/L*1024),int(((on-No)-cz+L/2)/L*1024)),9,(0,0,255),2)
    if n=='b': cv2.polylines(v,[np.int32(np.array(meta['pol'])*1024)],True,(0,200,255),3)
    hs=np.uint8(np.where(mm,q/16,0)); cv2.imwrite(n+'.jpg',np.hstack([v,cv2.cvtColor(cv2.resize(hs,(1024,1024)),cv2.COLOR_GRAY2BGR)]))
    meta[n]=dict(L=round(L,2),dh=round(float(hi-lo),2),medio=round(float((np.median(yy[mm])-lo)/(hi-lo)),4))
print(json.dumps(meta)); json.dump(meta,open('meta.json','w'))
cv2.imwrite('v.jpg',cv2.resize(np.vstack([cv2.imread('a.jpg'),cv2.imread('b.jpg')]),(1200,1200)))
