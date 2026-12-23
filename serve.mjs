import http from 'http';import fs from 'fs';import path from 'path';
const root=path.dirname(new URL(import.meta.url).pathname),port=+process.argv[2]||8080;
const t={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.png':'image/png','.json':'application/json'};
http.createServer((q,r)=>{let p=path.join(root,decodeURIComponent(q.url.split('?')[0]));if(p.endsWith('/'))p+='index.html';
fs.readFile(p,(e,b)=>{if(e){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':t[path.extname(p)]||'application/octet-stream','cache-control':'no-store'});r.end(b)})}).listen(port);
