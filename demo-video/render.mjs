// Usage: node render.mjs <chrome.exe> <out-dir> <profile-dir> [t1,t2,...|all] [clip-frames-dir]   Saves frames of scenes.html at 30 fps.
import {spawn} from 'node:child_process';import fs from 'node:fs';import path from 'node:path';import {pathToFileURL,fileURLToPath} from 'node:url';
const [,,chrome,out,prof,sel,clip]=process.argv,only=sel==="all"?"":sel,here=path.dirname(fileURLToPath(import.meta.url));fs.mkdirSync(out,{recursive:true});
const p=spawn(chrome,['--headless=new','--disable-gpu','--hide-scrollbars','--no-first-run','--remote-debugging-port=0','--user-data-dir='+path.resolve(prof),'--allow-file-access-from-files','about:blank']);
const url=await new Promise((r,j)=>{let b='';p.stderr.on('data',d=>{b+=d;const m=b.match(/ws:\/\/\S+/);if(m)r(m[0])});setTimeout(()=>j(Error('no browser '+b)),20000)});
const http=url.replace('ws://','http://').split('/devtools')[0];
const tab=(await(await fetch(http+'/json')).json()).find(x=>x.type==='page');
const ws=new WebSocket(tab.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);let n=0;const w={};
ws.onmessage=m=>{const d=JSON.parse(m.data);if(w[d.id]){w[d.id](d);delete w[d.id]}};
const c=(method,params={})=>new Promise(r=>{w[++n]=r;ws.send(JSON.stringify({id:n,method,params}))});
await c('Emulation.setDeviceMetricsOverride',{width:1280,height:720,deviceScaleFactor:1,mobile:false});
await c('Emulation.setFocusEmulationEnabled',{enabled:true});await c('Page.navigate',{url:pathToFileURL(path.join(here,process.env.PAGE||'scenes.html')).href+(clip?'#clip='+encodeURIComponent(pathToFileURL(path.resolve(clip)).href):'')});await new Promise(r=>setTimeout(r,1200));
const ts=only?only.split(',').map(Number):Array.from({length:30*(process.env.SECONDS_LONG||40)},(_,i)=>i/30);
for(let i=0;i<ts.length;i++){const d=await c('Runtime.evaluate',{expression:`draw(${ts[i]})`,awaitPromise:true,userGesture:true});if(d.result?.exceptionDetails)throw Error('frame '+ts[i]+': '+JSON.stringify(d.result.exceptionDetails).slice(0,300));
const s=await c('Page.captureScreenshot',{format:'jpeg',quality:94});fs.writeFileSync(path.join(out,(only?'t'+ts[i]:String(i).padStart(5,'0'))+'.jpg'),Buffer.from(s.result.data,'base64'))}
await c('Browser.close');p.kill();console.log('frames',ts.length);process.exit(0);
