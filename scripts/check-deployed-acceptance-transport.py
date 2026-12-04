"""Offline native-curl byte fidelity for the reviewed Python client's app() function."""
import ast,base64,hashlib,http.server,json,subprocess,sys,threading,types,uuid
from pathlib import Path
source=Path(sys.argv[1] if len(sys.argv)>1 else 'artifacts/launch-2026-12-02/hosted-success-v19/rolesift-hosted-success-client.py').read_text()
node=next(x for x in ast.parse(source).body if isinstance(x,ast.FunctionDef) and x.name=='app')
observed=[]
class Handler(http.server.BaseHTTPRequestHandler):
 def do_POST(self):
  raw=self.rfile.read(int(self.headers['Content-Length']));observed.append(raw)
  self.send_response(200);self.send_header('Content-Type','application/json');self.end_headers();self.wfile.write(b'{"ok":true}')
 def log_message(self,*args):pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),Handler)
thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
original_run=subprocess.run
calls=[]
def native_curl(cmd,**kwargs):
 assert cmd[:2]==['curl','curl'] and cmd[3:5]==['--scope','team_moa2iiESFooaXyk0qqsig6hO'] and cmd[5]=='--'
 assert '--retry' not in cmd and '--location' not in cmd
 calls.append(cmd)
 return original_run(['/usr/bin/curl',cmd[2],*cmd[6:]],**kwargs)
scope={'json':json,'Path':Path,'subprocess':types.SimpleNamespace(run=native_curl),'VC':['curl'],'BASE':'http://127.0.0.1:'+str(server.server_port),'RUN':'transport-'+uuid.uuid4().hex,'secret':'synthetic-secret','base64':base64}
exec(compile(ast.Module(body=[node],type_ignores=[]),'<reviewed app function>','exec'),scope)
try:
 cases=['Graduate analyst — Example','Half ½, newline\n and slash\\end','"quoted"\r\nline\tTAB','é 日本語 😀']
 for text in cases:
  raw=json.dumps({'job_text':text},ensure_ascii=False,separators=(',',':'))
  status,data,_=scope['app']('/api/analyze-job',method='POST',body=raw,invocation='test')
  assert status==200 and data['ok'] and observed[-1]==raw.encode('utf-8')
  assert not Path('/private/tmp/'+scope['RUN']+'-body').exists()
  assert not Path('/private/tmp/'+scope['RUN']+'-headers').exists()
 print(json.dumps({'passed':True,'exactByteCases':len(cases),'clientSha':hashlib.sha256(source.encode()).hexdigest(),'providerCalls':0,'network':'loopback only'}))
finally:server.shutdown();server.server_close();thread.join()
