import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const root=fileURLToPath(new URL('dist/',import.meta.url));
const testRoot=fileURLToPath(new URL('test/',import.meta.url));
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.ttf':'font/ttf'};
const port=Number(process.env.PORT||4187);
createServer(async(req,res)=>{
  try{
    const path=new URL(req.url,'http://localhost').pathname;
    const isTest=['/__test__/browser.html','/__test__/browser.mjs'].includes(path);
    const base=isTest?testRoot:root;
    const requestedPath=isTest?path.replace('/__test__/','/'):path;
    const name=resolve(base,'.'+decodeURIComponent(requestedPath)+(requestedPath.endsWith('/')?'index.html':''));
    if(!name.startsWith(base.endsWith(sep)?base:base+sep))throw Error('outside root');
    const info=await stat(name);if(!info.isFile())throw Error('not file');
    res.writeHead(200,{'Content-Type':extname(name)==='.mjs'?'text/javascript; charset=utf-8':types[extname(name)]||'application/octet-stream','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'});res.end(await readFile(name));
  }catch{res.writeHead(404);res.end('Not found');}
}).listen(port,'127.0.0.1',()=>console.log(`Local: http://127.0.0.1:${port}`));
