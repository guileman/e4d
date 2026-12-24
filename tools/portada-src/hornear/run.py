import threading,http.server,functools,base64,numpy as np,json,os
R='/home/claude/modelos3d'; O='/home/claude/build-visor/hornear/'
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
    def do_GET(self):
        if self.path=='/h.html':
            b=b'<body><script src="/h.b.js"></script>'; self.send_response(200); self.send_header('content-type','text/html'); self.end_headers(); self.wfile.write(b); return
        if self.path=='/h.b.js':
            self.send_response(200); self.end_headers(); self.wfile.write(open(O+'h.b.js','rb').read()); return
        super().do_GET()
s=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(H,directory=R)); threading.Thread(target=s.serve_forever,daemon=True).start()
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    for k,f in [('escombros-loma-verde','modelo.glb'),('frigorifico-rn11','modelo-media.glb')]:
        pg=b.new_page(); pg.set_default_timeout(400000); pg.on('console',lambda m:print(m.text[:200]))
        pg.goto(f'http://127.0.0.1:{s.server_address[1]}/h.html')
        bb=pg.evaluate("u=>cargar(u)",f'/models/{k}/{f}'); print(k,bb,flush=True)
        cx=(bb[0][0]+bb[1][0])/2; cz=(bb[0][2]+bb[1][2])/2; l=max(bb[1][0]-bb[0][0],bb[1][2]-bb[0][2])
        json.dump(dict(bb=bb,cx=cx,cz=cz,l=l),open(O+k+'.json','w'))
        open(O+k+'.png','wb').write(base64.b64decode(pg.evaluate(f"color({cx},{cz},{l},4096)").split(',')[1]))
        a=np.frombuffer(base64.b64decode(pg.evaluate(f"altura({cx},{cz},{l},2048)")),'<f4').reshape(2048,2048,2)[::-1]
        np.save(O+k+'.npy',a); print(k,'ok',flush=True); pg.close()
    b.close()
