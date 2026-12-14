# Writes scenes-guide.html: the demo in the order of the TCC Video Demo Guide. The tool scenes run the real page in ../tip-page.
b = open('build180.py', encoding='utf-8').read().split("\nH = [")[0]; exec(b)
css += '''
#tool{position:absolute;inset:0;background:#f4f1e6;z-index:5}#tool{overflow:hidden}#tool iframe{width:1280px;height:720px;border:0;transform-origin:0 0}
#tcap{position:absolute;left:0;right:0;bottom:0;height:82px;background:#12372a;color:#fff;font-size:31px;font-weight:600;display:flex;align-items:center;padding:0 40px}
#cur{position:absolute;width:34px;height:34px;z-index:9;left:0;top:0;filter:drop-shadow(0 2px 3px rgba(0,0,0,.4))}#ring{position:absolute;width:60px;height:60px;border:5px solid #f6c945;border-radius:50%;z-index:8;opacity:0}
.rules{display:grid;grid-template-columns:repeat(3,1fr);gap:24px;margin-top:40px;width:1100px}.rules div{background:#1d4a3a;border-radius:18px;padding:24px 28px}.rules b{font-size:32px;color:#f6c945;display:block}.rules p{font-size:25px;line-height:1.35;margin-top:8px}
'''
w = lambda h, d: f'<div class="r" data-d="{d}">{h}</div>'
RA = [('Rice', 3, '7,350', .1, 0), ('Beans', 2, '3,200', .2, 0), ('Yam', 2, '2,200', .28, 0), ('Garri', 1, '950', .36, 0), ('Onions', 1, '1,300', .44, 0)]
money = lambda i, left, d: f'<div class="side"><div class="l">Money for food</div><div class="n">₦15,000</div><div class="bl"><i id="{i}"></i></div><div class="r" data-d="{d}"><div class="l">Left to save</div><div class="n y">₦{left}</div></div></div>'
TOOL = '<!--tool-->'
H = [
 full('0,4.95', '₦15,000 for a week of food.'),
 basket(RA, '15,000', 'One family, one week', .62) + money('m1', '0', .7),
 split('1.2,4.95', -560, '<h2 class="t">Food prices up<br><span class="y">about 16%</span> in a year</h2><div class="pts"><p class="r" data-d=".62">Some families eat less</p><p class="r" data-d=".82">Or skip meals</p></div>') + '<div class="fine" style="left:90px;width:640px">Cross River State, year to October 2026.<br>Nairametrics, citing NBS.</div>',
 '<div class="col" style="width:1080px"><h1 style="font-size:84px">Calabar <span class="y">Food Tips</span></h1><div class="sub r" data-d=".15" style="font-size:42px;color:#fff">Helps struggling families choose what to buy,<br>with one free WhatsApp tip a week.</div></div>',
 TOOL, TOOL, TOOL, TOOL,
 phone('One tip <span class="y">on WhatsApp</span>', 'This is the message<br>the tool wrote.', ['<span id="real" style="white-space:pre-line"></span>'], '<div class="me r" data-d="1">YES</div>').replace('<div class="ex">Example prices</div>', ''),
 basket(R2, '13,500', 'The same family, with one tip', .3) + money('m2', '1,500', .5),
 TOOL, TOOL,
 '<div class="col" style="width:1100px"><h2 class="t">Under the hood</h2><div class="sub" style="margin-top:12px">Predict only when it has earned trust. If not, swap.</div><div class="rules"><div class="r" data-d=".25"><b>Rice</b><p>Predictions right 30 of 44 times: 68%</p></div><div class="r" data-d=".35"><b>Garri</b><p>Predictions right 36 of 62 times: 58%</p></div><div class="r" data-d=".6"><b>Needed</b><p>70% before any prediction goes to a family</p></div></div><div class="sub r" data-d=".8">Nothing has reached 70% yet, so <b class="y">families get swaps</b>.</div></div><div class="fine" style="left:90px">Replayed on World Bank surveyed prices, South South average, 2017 to 2026.</div>',
 split('5.05,9.95', -260, '<h2 class="t">No family has received a tip yet</h2><div class="sub r" data-d=".4" style="font-size:40px">Next: a test with<br><b class="y">5 to 10 Calabar families</b></div><div class="sub r" data-d=".75" style="font-size:30px">Goal: at least half say a tip changed<br>something they bought.</div>'),
 '<img class="clip" data-clip="10.05,14.95"><div class="dim"></div><div class="col" style="width:1080px"><h1 style="font-size:92px">Calabar <span class="y">Food Tips</span></h1><div class="sub r" data-d=".28" style="font-size:46px;color:#fff">Sure, or swap.</div><div class="sub r" data-d=".8" style="font-size:38px">Thank you.</div></div><div class="fine" style="left:90px;color:#dfece5">People scenes are AI-generated. Family, basket and tip prices are examples.</div>']
js = open('scenes180.html', encoding='utf-8').read(); js = js[js.index('<script src="timing.js">'):js.index(' if(i==2){')].replace('timing.js', 'timing-guide.js')
js += ''' if(i==1){let l=15000;[[.1,7350],[.2,3200],[.28,2200],[.36,950],[.44,1300]].forEach(([d,p])=>l-=p*e((t-at(d))/.5));$('m1').style.width=l/150+'%'}
 if(i==9)$('m2').style.width=10*e((t-at(.5))/.7)+'%';
}tool(t)};
// Everything below clicks and types in the real tip page.
const fr=()=>$('fr').contentDocument,T=i=>S[i].say,E=i=>S[i].say+S[i].len,NEXT=i=>S[i+1].start,q=id=>fr().getElementById(id);
const P={ap:[9800,3800,3200,2200,1300],ak:[4,4,2,2,1],bp:[10000,3880,3260,2240,1340],bk:[4,4,2,2,1],l:[2400,940,1600,1100,1290],m:[2250,930,1580,1090,1270]};let acts=null,done=0,caps;
function plan(){acts=[];const type=(id,v,t0,dur)=>{const s=String(v);acts.push({t:t0,id,move:1});for(let k=0;k<=s.length;k++)acts.push({t:t0+dur*k/s.length,id,set:s.slice(0,k)})},click=(id,t)=>acts.push({t,id,click:1,move:1});
 const cells=[];for(let r=0;r<5;r++)for(const c of['ap','ak','bp','bk','l','m'])cells.push([c+r,P[c][r]]);
 const a=T(4)+.6,slow=[1.1,.6,1.1,.6,1,1];let t=a;cells.forEach(([id,v],n)=>{const d=n<6?slow[n]*.62:(NEXT(5)-.9-(a+3.35))/24;type(id,v,t,d*.7);t+=d});
 click('go',T(6)+S[6].len*.08);click('ok',T(7)+.9);click('copy',T(7)+S[7].len*.72);
 type('ap0',8400,T(10)+.2,.6);type('bp0',8480,T(10)+1.1,.6);type('l0',2100,T(10)+2,.4);type('m0',2100,T(10)+2.6,.4);click('go',T(10)+3.5);
 type('bp1',3200,T(11)+.2,.7);click('go',T(11)+1.9);
 acts.sort((x,y)=>x.t-y.t);caps=[[4,'We enter this week\\'s prices from two markets'],[5,'Every price becomes naira per kg'],[6,'Not sure enough to predict? It gives a swap'],[7,'A person checks every tip before it goes out'],[10,'Nothing unusual? It says buy as normal'],[11,'Cheaper at one market? It says where']]}
// Camera: [from, zoom, centre x, centre y]. Zooms in on the tip while the voice explains it.
const cam=()=>[[0,1,640,319],[T(6)+2,1.85,1003,245],[T(6)+12.7,1.85,1003,440],[T(7)-1.3,1,640,319],[T(10)+4,1.6,1003,285],[T(11)-.9,1,640,319],[T(11)+2.5,1.6,1003,285]];
const view=t=>{const K=cam(),i=K.filter(k=>k[0]<=t).length-1,a=K[Math.max(0,i-1)],b=K[i],f=Math.min(1,(t-b[0])/.8),z=f*f*(3-2*f);return[1,2,3].map(n=>a[n]+(b[n]-a[n])*z)};
const seen={};function tool(t){if(!acts)plan();const on=[[4,8],[10,12]].some(([a,b])=>t>=S[a].start&&t<S[b].start+F),n=$('tool');
 while(done<acts.length&&acts[done].t<=t){const a=acts[done++],x=q(a.id);if('set'in a){x.value=a.set;x.dispatchEvent(new (fr().defaultView.Event)('input',{bubbles:true}))}if(a.click){x.click();if(a.id==='copy'){$('real').innerHTML=q('msg').innerHTML}}}
 n.style.visibility=on?'visible':'hidden';$('cur').style.visibility=$('ring').style.visibility=on?'visible':'hidden';if(!on)return;
 const g=S.findIndex((s,i)=>t>=s.start&&(i+1>=S.length||t<S[i+1].start)),sa=t<S[8].start+F?S[4].start:S[10].start,eb=t<S[8].start+F?S[8].start:S[12].start;n.style.opacity=t<eb?Math.min(1,(t-sa)/F):1-Math.min(1,(t-eb)/F);
 const c=caps.filter(c=>c[0]<=g).pop();$('tcap').textContent=c?c[1]:'';
 const mv=acts.filter(a=>a.move),k=mv.filter(a=>a.t<=t).length,pos=a=>{if(!a)return[640,600];const r=q(a.id).getBoundingClientRect();return r.width?(seen[a.id+a.t]=[r.left+Math.min(r.width*.5,130),r.top+r.height*.55]):(seen[a.id+a.t]||[900,540])};
 const[vs,vx,vy]=view(t);$('fr').style.transform=`translate(${640-vs*vx}px,${319-vs*vy}px) scale(${vs})`;const mp=p=>[640+(p[0]-vx)*vs,319+(p[1]-vy)*vs];
 const p0=pos(mv[k-1]),nx=mv[k],p1=nx?pos(nx):p0,lead=Math.min(.6,nx?nx.t-(mv[k-1]?mv[k-1].t:0):.6),f=nx?1-Math.min(1,Math.max(0,(nx.t-t)/lead)):0,z=f*f*(3-2*f);
 const cp=mp([p0[0]+(p1[0]-p0[0])*z,p0[1]+(p1[1]-p0[1])*z]);$('cur').style.transform=`translate(${cp[0]}px,${cp[1]}px)`;
 const cl=acts.filter(a=>a.click&&a.t<=t).pop(),ag=cl?t-cl.t:9;$('ring').style.opacity=Math.max(0,1-ag/.5);if(ag<.5){const r=mp(pos(cl));$('ring').style.transform=`translate(${r[0]-30}px,${r[1]-30}px) scale(${.5+ag*1.6})`}
}</script>'''
body = ''.join(sec(i + 1, h) for i, h in enumerate(H)) + '''<div id="tool" style="visibility:hidden"><iframe id="fr" allow="clipboard-write" src="../tip-page/index.html"></iframe><div id="tcap"></div></div><div id="ring"></div>
<svg id="cur" viewBox="0 0 24 24" style="width:34px;height:34px;right:auto;bottom:auto"><path d="M3 2l7 18 2.6-7.4L20 10z" fill="#17261f" stroke="#fff" stroke-width="1.6"/></svg>'''
open('scenes-guide.html', 'w', encoding='utf-8').write('<!doctype html><html lang="en"><meta charset="utf-8"><title>Calabar Food Tips: demo</title>\n' + css + '</style><body>\n' + body + js + '</body></html>')
print(len(H), 'scenes')
