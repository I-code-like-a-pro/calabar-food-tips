// The one-page tip maker: type this week's prices, get one tip to copy into WhatsApp, and keep a log in this browser.
import { decideTip, fullMessage, naira, perKg, type Decided, type FoodPrices } from '../model/rules.ts';

const $ = (id: string) => document.getElementById(id)!;
const input = (id: string) => document.getElementById(id) as HTMLInputElement;
const FOODS = ['Rice', 'Garri', 'Beans', 'Yam', 'Onions'], KEY = 'calabar-food-tips-log';
const SIDES = ['a', 'b'] as const;
let tip: Decided | null = null;

interface Logged { date: string; example: boolean; kind: string; message: string; prices: FoodPrices[]; why: string }

$('tb').innerHTML = FOODS.map((f, i) => `<tr><td>${f}</td>` + SIDES.map(m => {
  const where = m === 'a' ? 'first' : 'second';
  return `<td><input type="number" min="0" id="${m}p${i}" aria-label="${f} price, ${where} market"></td><td class="kg"><input type="number" min="0" step="any" id="${m}k${i}" aria-label="${f} size in kg, ${where} market"></td><td class="pk" id="${m}u${i}"></td>`;
}).join('') + `<td><input type="number" min="0" id="l${i}" aria-label="${f} last week, naira per kg"></td><td><input type="number" min="0" id="m${i}" aria-label="${f} last month, naira per kg"></td></tr>`).join('');

const num = (id: string) => parseFloat(input(id).value) || 0;
const read = (): FoodPrices[] => FOODS.map((name, i) => ({ name, a: { price: num('ap' + i), kg: num('ak' + i) }, b: { price: num('bp' + i), kg: num('bk' + i) }, last: num('l' + i), month: num('m' + i) }));
const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;' };
const esc = (s: string) => s.replace(/[&<>]/g, c => ESCAPES[c]), bold = (s: string) => esc(s).replace(/\*(.+?)\*/g, '<b>$1</b>');
const today = () => new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const text = () => fullMessage(tip!, today(), input('ex').checked);

function reset(): void {
  tip = null;
  $('out').classList.add('hide');
  $('empty').classList.remove('hide');
  $('empty').textContent = 'Enter the prices, then press the yellow button.';
}
function approve(v: boolean): void {
  input('ok').checked = v;
  (document.getElementById('copy') as HTMLButtonElement).disabled = (document.getElementById('save') as HTMLButtonElement).disabled = !v;
  $('said').textContent = '';
}

document.querySelector('table')!.addEventListener('input', () => {
  read().forEach((f, i) => SIDES.forEach(m => { const v = perKg(f[m]); $(m + 'u' + i).textContent = v ? naira(v) + '/kg' : ''; }));
  reset();
});
input('ex').onchange = () => { if (tip) { $('msg').innerHTML = bold(text()); approve(false); } };
$('go').onclick = () => {
  tip = decideTip(read(), [input('ma').value || 'Market A', input('mb').value || 'Market B']);
  if (tip.kind === 'empty') { const why = tip.why; reset(); $('empty').textContent = why; return; }
  $('empty').classList.add('hide');
  $('out').classList.remove('hide');
  $('chk').innerHTML = tip.checks.map(c => `<p class="${c.hit ? 'hit' : c.unsure ? 'uns' : ''}"><b>${c.name}</b><span>${esc(c.text)}</span></p>`).join('');
  $('msg').innerHTML = bold(text());
  $('why').textContent = tip.why;
  approve(false);
};
input('ok').onchange = () => approve(input('ok').checked);
$('copy').onclick = async () => {
  let done = false;
  try {
    await navigator.clipboard.writeText(text());
    done = true;
  } catch {
    const a = document.createElement('textarea');
    a.value = text();
    document.body.append(a);
    a.select();
    try { done = document.execCommand('copy'); } catch { /* not allowed */ }
    a.remove();
  }
  $('said').textContent = done ? 'Copied. Paste it in WhatsApp.' : 'Could not copy. Select the message and copy it.';
};
const log = (): Logged[] => { try { return JSON.parse(localStorage.getItem(KEY) || '[]') as Logged[]; } catch { return []; } };
function show(): void {
  const l = log();
  $('lg').classList.toggle('hide', !l.length);
  $('ll').innerHTML = l.map(x => `<li><span>${bold(x.message.split('\n').slice(1, -1).join(' '))}</span><span>${esc(x.date)}${x.example ? ', example' : ''}</span></li>`).join('');
}
$('save').onclick = () => {
  if (!tip) return;
  localStorage.setItem(KEY, JSON.stringify([{ date: today(), example: input('ex').checked, kind: tip.kind, message: text(), prices: read(), why: tip.why }, ...log()]));
  (document.getElementById('save') as HTMLButtonElement).disabled = true;
  $('said').textContent = 'Saved.';
  show();
};
show();
