import json,numpy as np,cv2,tifffile
from pyproj import Transformer
R='/home/claude/modelos3d/models/'; T=Transformer.from_crs(4326,32720,always_xy=True)
for k in ['escombros-loma-verde','frigorifico-rn11']:
    m=json.load(open(k+'.json')); 
    with tifffile.TiffFile(f'{R}{k}/ortofoto-{k}.tif') as t:
        p=t.pages[0]; s=p.tags['ModelPixelScaleTag'].value; tp=p.tags['ModelTiepointTag'].value; h,w=p.shape[:2]
    e0,n1=tp[3],tp[4]; e1=e0+w*s[0]; n0=n1-h*s[1]
    bb=m['bb']; print(k,'ortho',w*s[0],h*s[1],'modelo',bb[1][0]-bb[0][0],bb[1][2]-bb[0][2], 'geo',tp[3:5])
    g=json.load(open(f'{R}{k}/gcp.geojson'))
    # offset candidato: esquinas
    ox=e0-bb[0][0]; on=n1+bb[0][2]   # norte = on - z
    ox2=e1-bb[1][0]; on2=n0+bb[1][2]
    print('offsets',ox,on,ox2,on2)
    img=cv2.imread(k+'.png',cv2.IMREAD_UNCHANGED); al=img[...,3:]/255; v=(img[...,:3]*1.0).astype(np.uint8)
    px=lambda E,N:(int(((E-ox)-m['cx']+m['l']/2)/m['l']*4096),int(((on-N)-m['cz']+m['l']/2)/m['l']*4096))
    for f in g['features']:
        q=px(*T.transform(*f['geometry']['coordinates'][:2])); cv2.circle(v,q,30,(0,0,255),6); cv2.putText(v,f['properties']['id'],q,0,2,(0,255,255),5)
    if 'esc' in k:
        vol=json.load(open(R+k+'/volumen.geojson'))
        for f in vol['features']:
            c=f['geometry']['coordinates'][0]; cv2.polylines(v,[np.array([px(*T.transform(*x[:2])) for x in c])],True,(0,200,255),8)
    json.dump(dict(m,ox=ox,on=on),open(k+'.json','w'))
    cv2.imwrite(k+'-v.jpg',cv2.resize(v,(1000,1000),interpolation=cv2.INTER_AREA))
    a=np.load(k+'.npy'); hh=a[...,0][a[...,1]>0]; print(np.percentile(hh,[0,.1,1,5,50,95,99,99.9,100]), (a[...,1]>0).mean())
v=np.hstack([cv2.imread(k+'-v.jpg') for k in ['escombros-loma-verde','frigorifico-rn11']]); cv2.imwrite('v.jpg',v)
