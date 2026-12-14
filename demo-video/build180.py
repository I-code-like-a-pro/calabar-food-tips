# Writes scenes180.html. data-d = when a part appears, as a share of that scene's spoken line. Timing comes from timing.js.
s = open('scenes60.html', encoding='utf-8').read(); css = s[s.index('<style>'):s.index('</style>')]
css += '''
.chip{display:inline-block;background:#f6c945;color:#12372a;font-size:24px;font-weight:700;border-radius:999px;padding:6px 22px;margin-bottom:22px}
.col{position:absolute;left:90px;top:0;bottom:0;width:600px;display:flex;flex-direction:column;justify-content:center;align-items:flex-start}
.panel{position:absolute;right:0;top:0;width:500px;height:720px;overflow:hidden}.panel img{position:absolute;top:0;height:720px;width:1280px}
.big{font-size:150px;font-weight:700;line-height:1;letter-spacing:-5px;color:#f6c945}
.pts{display:grid;gap:22px;margin-top:38px}.pts p{font-size:40px;font-weight:600}
.card{background:#fffdf6;color:#17261f;border-radius:22px;padding:26px 34px}
.bk{position:absolute;left:90px;top:128px;width:610px}.bk div{display:grid;grid-template-columns:1fr 100px 150px;font-size:31px;padding:13px 0;border-top:2px solid #e6e2d3;font-variant-numeric:tabular-nums}
.bk div span:not(:first-child){text-align:right}.bk .tot{font-weight:700}.bk .hi{background:#fbe9ae;margin:0 -16px;padding:13px 16px;border-radius:8px}
.side{position:absolute;left:770px;top:128px;width:420px}.side .l{font-size:30px;color:#cfe3d8}.side .n{font-size:88px;font-weight:700;letter-spacing:-2px;font-variant-numeric:tabular-nums;line-height:1.15}
.hd{position:absolute;left:90px;top:44px;font-size:42px;font-weight:700}
.bl{height:30px;background:#0c2a20;border-radius:8px;margin:14px 0 34px;overflow:hidden}.bl i{display:block;height:100%;background:#f6c945;border-radius:8px}
.conv{display:grid;gap:20px;margin-top:40px}.conv div{display:grid;grid-template-columns:560px 80px 1fr;align-items:center;font-size:36px;font-weight:600}.conv i{font-style:normal;color:#f6c945;font-size:40px}
.dots{display:grid;grid-template-columns:repeat(10,46px);gap:14px;margin-top:34px}.dots i{width:46px;height:46px;border-radius:50%;background:#34594b}.dots i.k{background:#f6c945}
.dim{position:absolute;inset:0;background:rgba(10,32,24,.78)}
.foods{position:absolute;right:60px;top:60px;width:270px;font-size:30px;font-weight:600;padding:20px 30px}.foods p{padding:7px 0}
'''
def sec(n, html, cls='s'): return f'<section class="{cls}" id="s{n}">{html}</section>\n'
def full(c, cap, more=''): return f'<img class="clip" data-clip="{c}"><div class="cap">{cap}</div>{more}'
def split(c, left, html): return f'<div class="col">{html}</div><div class="panel"><img style="left:{left}px" data-clip="{c}"></div>'
def phone(head, sub, body, yes=''):
    b = ''.join(f'<div>{x}</div>' for x in body)
    return f'''<div class="left"><h1>{head}</h1><p>{sub}</p></div><div class="phone rise"><div class="scr"><div class="top"><div class="av">CF</div><div><b>Calabar Food Tips</b><small>Once a week</small></div></div><div class="b r" data-d=".12"><div class="ex">Example prices</div>{b}</div>{yes}</div></div>'''
def basket(rows, tot, hd, i):
    r = ''.join(f'<div class="r {"hi" if h else ""}" data-d="{d}"><span>{a}</span><span>{q} kg</span><span>₦{p}</span></div>' for a, q, p, d, h in rows)
    return f'<div class="hd">{hd}<span class="tag">example prices</span></div><div class="bk card">{r}<div class="tot r" data-d="{i}"><span>Total</span><span></span><span>₦{tot}</span></div></div>'
R1 = [('Rice', 3, '7,350', .32, 0), ('Beans', 2, '3,200', .42, 0), ('Yam', 2, '2,200', .5, 0), ('Garri', 1, '950', .58, 0), ('Onions', 1, '1,300', .66, 0)]
R2 = [('Rice', 2, '4,900', .2, 1), ('Beans', 2, '3,200', .0, 0), ('Yam', 2, '2,200', .0, 0), ('Garri', 2, '1,900', .36, 1), ('Onions', 1, '1,300', .0, 0)]
H = [
 full('0,4.95', 'Her family needs to eat.<br>But food has become expensive.'),
 '<div class="col" style="width:1100px"><h2 class="t">The same food now costs more</h2><div class="cmp" style="width:1100px"><div>A year ago<div class="bar" data-w="800" data-d=".05" style="background:#cfe3d8">₦100 of food</div></div><div>Now<div class="bar" data-w="928" data-d=".3" style="background:#f6c945">about ₦116 for the same food</div></div></div><div class="sub r" data-d=".62">Same income. Less food.</div></div><div class="fine" style="left:90px">Cross River State, year to October 2026, up 16.3%. Nairametrics, citing NBS.</div>',
 basket(R1, '15,000', 'One family, one week', .85) + '<div class="side"><div class="l">Money for food</div><div class="n">₦15,000</div><div class="bl"><i id="m1"></i></div><div class="r" data-d=".85"><div class="l">Money left</div><div class="n y">₦0</div></div></div>',
 '<div class="col" style="width:1000px"><h2 class="t">Nothing is left to save</h2><div class="pts"><p class="r" data-d=".3">Nothing for school</p><p class="r" data-d=".42">Nothing for transport</p><p class="r" data-d=".52">Nothing for an emergency</p></div><div class="sub r" data-d=".74" style="font-size:38px"><span class="y">Next week, it starts again.</span></div></div>',
 split('1.2,4.95', -560, '<h2 class="t">So some families<br>cut back</h2><div class="pts"><p class="r" data-d=".24">Smaller portions</p><p class="r" data-d=".43">Fewer meals</p><p class="r" data-d=".58">Going without food<br>they can\'t afford</p></div>'),
 '<div class="pad" style="height:100%"><div class="two"><div class="list r" data-d=".0"><b>Example price list</b><div>Rice, 1 kg<span>₦2,450</span></div><div>Garri, 1 kg<span>₦950</span></div><div>Beans, 1 kg<span>₦1,600</span></div><div>Yam, 1 kg<span>₦1,100</span></div></div><div><h2 class="t">A price app<br>shows a list.</h2><h2 class="t y r" data-d=".62" style="margin-top:22px">The family still has to work out what to do.</h2></div></div></div>',
 '<div class="col" style="width:1050px"><h1 style="font-size:96px">We just <span class="y">give tips.</span></h1><div class="sub r" data-d=".35" style="font-size:40px">One free WhatsApp message a week,<br>to help the money go further.</div></div>',
 full('5.05,9.95', 'We visit two Calabar markets each week.<div class="r y" data-d=".6" style="font-size:32px;margin-top:8px">Rice, garri, beans, yam and onions</div>'),
 '<div class="col" style="width:1100px"><h2 class="t">We make prices fair to compare</h2><div class="conv"><div class="r" data-d=".05"><span>4 kg bucket of garri, ₦3,800</span><i>→</i><span class="y">₦950 per kg</span></div><div class="r" data-d=".2"><span>50 kg bag of rice, ₦122,500</span><i>→</i><span class="y">₦2,450 per kg</span></div><div class="r" data-d=".35"><span>2 kg of beans, ₦3,200</span><i>→</i><span class="y">₦1,600 per kg</span></div></div></div><div class="fine" style="left:90px">Example prices.</div>',
 '<div class="col" style="width:1100px"><h2 class="t">We look for what is unusual</h2><div class="sub" style="margin-top:12px">How much does rice cost next to garri?</div><div class="cmp" style="width:1000px"><div>Usually<div class="bar" data-w="660" data-d=".05" style="background:#cfe3d8">about 2.2 times as much</div></div><div>This week <span class="tag">example prices</span><div class="bar" data-w="780" data-d=".42" style="background:#f6c945">2.6 times as much</div></div></div></div><div class="fine" style="left:90px">Usual level: World Bank surveyed prices, South South average, 2017 to 2026.</div>',
 phone('The family gets<br><span class="y">one clear tip</span>', 'A person on our team<br>checks it before it goes out.', ['<b>Food tip for this week</b>', 'Rice is unusually expensive next to garri this week.', '<b>Swap 1 kg of rice for garri and save about ₦1,500.</b>', 'Beans and yam: no tip this week, buy as normal.', 'Did this help? Reply YES or NO.']),
 basket(R2, '13,500', 'The same family, with one tip', .55) + '<div class="side"><div class="l">Money for food</div><div class="n">₦15,000</div><div class="bl"><i id="m2"></i></div><div class="r" data-d=".78"><div class="l">Money left</div><div class="n y">₦1,500</div></div></div>',
 full('10.05,14.95', 'One small tip. She decides.'),
 phone('Where it\'s <span class="y">cheaper</span>', 'Same food, less money.', ['<b>Food tip for this week</b>', '<b>Garri is ₦150 less per kg at Market&nbsp;B.</b>', 'Check your transport cost before you&nbsp;go.', 'Did this help? Reply YES or NO.']),
 phone('What just <span class="y">jumped</span>', 'A warning before they pay.', ['<b>Food tip for this week</b>', '<b>Onions jumped this week. Buy only what you need.</b>', 'Did this help? Reply YES or NO.']),
 phone('Nothing unusual? <span class="y">We say so</span>', 'We don\'t invent a tip.', ['<b>Food tip for this week</b>', '<b>No big changes this week. Buy as normal.</b>']),
 '<div class="col" style="width:1050px"><h2 class="t">We don\'t guess future prices</h2><div class="dots">' + ''.join(f'<i class="r {"k" if i < 16 else ""}" data-d="{.2 + i * .012:.3f}"></i>' for i in range(30)) + '</div><div class="sub r" data-d=".5">In our test, predictions were right <b class="y">16 times out of 30</b>.<br>So our tips use prices we have checked.</div></div><div class="fine" style="left:90px">Tested on World Bank surveyed prices, South South average.</div>',
 split('5.05,9.95', -260, '<span class="chip">Still an idea</span><h2 class="t">No family has received a tip yet</h2><div class="sub r" data-d=".5" style="font-size:38px">Next step: a small test with<br><b class="y">5 to 10 Calabar families</b></div>'),
 '<div class="col" style="width:1050px"><div class="big">Half</div><h2 class="t" style="margin-top:24px">Our goal: at least half say a tip changed something they bought</h2></div>',
 '<img class="clip" data-clip="13,14.95"><div class="dim"></div><div class="col" style="width:1050px"><h1 style="font-size:92px">Calabar <span class="y">Food Tips</span></h1><div class="sub r" data-d=".35" style="font-size:42px;color:#fff">Food is expensive.<br>One free tip a week can help families choose better.</div></div><div class="fine" style="left:90px;color:#dfece5">People scenes are AI-generated. Basket and tip prices are examples.</div>']
js = '''<script src="timing.js"></script><script>
const S=window.TIMING.scenes,TOTAL=window.TIMING.total,F=.35,dir=new URLSearchParams(location.hash.slice(1)).get('clip');
const e=x=>{x=Math.max(0,Math.min(1,x));return 1-(1-x)**3},$=i=>document.getElementById(i);
window.draw=async t=>{for(let i=0;i<S.length;i++){const n=$('s'+(i+1)),a=S[i].start,b=i+1<S.length?S[i+1].start:TOTAL+1,on=t>=a&&t<b+F,at=d=>S[i].say+d*S[i].len;
 n.style.visibility=on?'visible':'hidden';n.style.zIndex=i;n.style.opacity=i?Math.min((t-a)/F,1):1;if(!on)continue;
 n.querySelectorAll('.r').forEach(x=>{const d=+x.dataset.d,k=d?e((t-at(d))/.45):1;x.style.opacity=k;x.style.transform=`translateY(${(1-k)*16}px)`});
 n.querySelectorAll('.bar').forEach(x=>{const k=e((t-at(+x.dataset.d))/.9);x.style.width=k*x.dataset.w+'px';x.style.paddingLeft=k*24+'px';x.style.color=k>.8?'#17261f':'transparent'});
 n.querySelectorAll('.rise').forEach(x=>x.style.transform=`translateY(${(1-e((t-a)/.7))*700}px)`);
 for(const im of n.querySelectorAll('[data-clip]')){const [c0,c1]=im.dataset.clip.split(',').map(Number),len=Math.min(b,TOTAL)+F-a,f=Math.min(450,(c0+(t-a)*Math.min(1,(c1-c0)/len))*30);
  im.src=dir+'/'+String(Math.round(f)).padStart(5,'0')+'.jpg';await im.decode()}
 if(i==2){let left=15000;[[.32,7350],[.42,3200],[.5,2200],[.58,950],[.66,1300]].forEach(([d,p])=>left-=p*e((t-at(d))/.6));$('m1').style.width=left/150+'%'}
 if(i==11)$('m2').style.width=10*e((t-at(.78))/.7)+'%';
}};</script>'''
open('scenes180.html', 'w', encoding='utf-8').write('<!doctype html><html lang="en"><meta charset="utf-8"><title>Calabar food tips: three-minute demo</title>\n' + css + '</style><body>\n' + ''.join(sec(i + 1, h) for i, h in enumerate(H)) + js + '</body></html>')
print(len(H), 'scenes')
