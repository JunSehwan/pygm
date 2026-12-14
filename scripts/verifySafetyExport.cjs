const http=require('node:http');
const path=require('node:path');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../out');
if(!fs.existsSync(path.join(root,'2weeks.html')))throw new Error('Run npm run build first.');
const server=http.createServer((request,response)=>{
  let pathname=decodeURIComponent(new URL(request.url,'http://localhost').pathname);
  if(pathname==='/')pathname='/index.html';
  let file=path.resolve(root,`.${pathname}`);
  if(!file.startsWith(root+path.sep)){response.writeHead(403);response.end();return;}
  if(fs.existsSync(file)&&fs.statSync(file).isDirectory()&&fs.existsSync(file+'.html'))file+='.html';
  if(!fs.existsSync(file)&&!path.extname(file))file+='.html';
  if(!fs.existsSync(file)||!fs.statSync(file).isFile()){response.writeHead(404);response.end();return;}
  response.setHeader('Content-Type',file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.js')?'application/javascript':'text/css');
  fs.createReadStream(file).pipe(response);
});
server.listen(0,'127.0.0.1',async()=>{
  try {
    const base=`http://127.0.0.1:${server.address().port}`;
    const routes=['/2weeks','/2weeks?utm_source=ig','/2weeks/register','/2weeks/register?stage=optional','/2weeks/proposal/dashboard','/about/privacy','/about/service'];
    let checks=0;
    for(const userAgent of ['Mozilla/5.0 desktop smoke test','Mozilla/5.0 iPhone mobile smoke test'])for(const route of routes){
      const response=await fetch(base+route,{headers:{'User-Agent':userAgent}});assert.equal(response.status,200,route);
      const html=await response.text();assert.ok(html.includes('__NEXT_DATA__'),route);checks++;
      if(route==='/about/privacy'){
        const text=html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,'').replace(/<[^>]+>/g,'');
        assert.match(text,/개정 시행일:\s*2026-12-01/);
        assert.match(text,/처리 완료[\s\S]{0,40}90일/);
      }
      if(route==='/2weeks'){
        for(const id of ['tw-coffee-title','profile-info','reviews','cost','faq','tw-final-apply'])assert.ok(html.includes(`id="${id}"`),id);
        assert.doesNotMatch(html,/회사.{0,18}수락 후 공개/);
        const scripts=[...html.matchAll(/<script[^>]*src="([^"]+)"/g)].map(m=>m[1]).filter(p=>p.startsWith('/_next/')).slice(0,3);
        for(const script of scripts)assert.equal((await fetch(base+script)).status,200,script);
      }
    }
    console.log(`PASS: ${checks} exported HTML route/user-agent checks plus JavaScript assets. This is HTTP/SSR validation, not browser layout or interaction validation.`);
  }catch(error){console.error(error.message);process.exitCode=1;}finally{server.close();}
});
