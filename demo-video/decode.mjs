// Usage: node decode.mjs <chrome.exe> <in.mp3> <out.wav> <profile-dir>   Turns an MP3 into a 24 kHz mono WAV using Chrome.
import {spawn} from 'node:child_process';import fs from 'node:fs';import path from 'node:path';
const [,,chrome,inp,out,prof]=process.argv,p=spawn(chrome,['--headless=new','--no-first-run','--remote-debugging-port=0','--user-data-dir='+path.resolve(prof),'about:blank']);
const url=await new Promise((r,j)=>{let b='';p.stderr.on('data',d=>{b+=d;const m=b.match(/ws:\/\/\S+/);if(m)r(m[0])});setTimeout(()=>j(Error('no browser')),20000)});
const tab=(await(await fetch(url.replace('ws://','http://').split('/devtools')[0]+'/json')).json()).find(x=>x.type==='page'),ws=new WebSocket(tab.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);
const run=e=>new Promise(r=>{ws.onmessage=m=>r(JSON.parse(m.data));ws.send(JSON.stringify({id:1,method:'Runtime.evaluate',params:{expression:e,awaitPromise:true,returnByValue:true}}))});
const r=await run(`(async()=>{const b=Uint8Array.from(atob("${fs.readFileSync(inp).toString('base64')}"),c=>c.charCodeAt(0));const a=await new OfflineAudioContext(1,24000,24000).decodeAudioData(b.buffer);const n=a.getChannelData(0),o=new Int16Array(n.length);for(let i=0;i<n.length;i++)o[i]=Math.max(-1,Math.min(1,n[i]))*32767;const u=new Uint8Array(o.buffer);let s='';for(let i=0;i<u.length;i+=8192)s+=String.fromCharCode(...u.subarray(i,i+8192));return btoa(s)})()`);
if(!r.result?.result?.value)throw Error(JSON.stringify(r).slice(0,400));const d=Buffer.from(r.result.result.value,'base64'),h=Buffer.alloc(44);
h.write('RIFF',0);h.writeUInt32LE(36+d.length,4);h.write('WAVEfmt ',8);h.writeUInt32LE(16,16);h.writeUInt16LE(1,20);h.writeUInt16LE(1,22);h.writeUInt32LE(24000,24);h.writeUInt32LE(48000,28);h.writeUInt16LE(2,32);h.writeUInt16LE(16,34);h.write('data',36);h.writeUInt32LE(d.length,40);
fs.writeFileSync(out,Buffer.concat([h,d]));console.log('seconds',(d.length/48000).toFixed(2));p.kill();process.exit(0);
