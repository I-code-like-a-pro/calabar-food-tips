// The team page: this week's prices, the tip they lead to, sending it, the replies, and demo bookings.
// Types come straight from the stand-in backend, so the page and the server cannot drift apart.
import type { WeekView, TipResult, SendResult } from '../src/tips.ts';
import type { list as listBookings } from '../src/bookings.ts';
import type { RateStatus } from '../../model/rates.ts';

interface State extends WeekView {
  mode: 'test' | 'live'; examplesAllowed: boolean; foods: string[]; example: boolean; rate: RateStatus;
  families: { name: string; joined: string; active: boolean }[];
  tips: TipResult[];
  result?: SendResult;
}
type BookingRow = ReturnType<typeof listBookings>[number];

const $ = (id: string) => document.getElementById(id)!;
const input = (id: string) => document.getElementById(id) as HTMLInputElement;
const button = (id: string) => document.getElementById(id) as HTMLButtonElement;
const naira = (n: number) => '₦' + Math.round(n).toLocaleString('en-NG');
const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const safe = (text: unknown) => String(text).replace(/[&<>"]/g, c => ESCAPES[c]);
const bold = (text: string) => safe(text).replace(/\*(.+?)\*/g, '<b>$1</b>');
const longDate = (text: string) => new Date(text.slice(0, 10) + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const MARKETS = ['Watt Market', 'Marian Market'];
let state: State | undefined, example = false, unsaved = false, busy = false;

async function call<T = State>(url: string, data?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, data === undefined ? undefined : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  } catch {
    throw new Error('No connection to the server. Please try again.');
  }
  if (response.status === 401) { location.href = '/login'; throw new Error('Please sign in again.'); }
  const answer = await response.json();
  if (!response.ok) throw new Error((answer as { error: string }).error);
  return answer as T;
}

function say(id: string, text: string, bad = false): void {
  $(id).textContent = text;
  $(id).classList.toggle('bad', bad);
}

function showPrices(s: State): void {
  const locked = !!s.sentAt, off = locked ? 'disabled' : '';
  const saved = (food: string, slot: number): Partial<State['rows'][number]> => s.rows.find(r => r.food === food && r.slot === slot) || {};
  $('week').textContent = `Week of ${longDate(s.week)}.` + (locked ? ' The tip has gone out, so these prices are locked.' : '');
  for (const slot of [0, 1]) {
    input('market' + slot).value = s.rows.find(r => r.slot === slot)?.market || MARKETS[slot];
    input('market' + slot).disabled = locked;
  }
  $('rows').innerHTML = s.foods.map(food => {
    const cells = [0, 1].map(slot => {
      const { price = '', kg = '' } = saved(food, slot), where = slot ? 'second market' : 'first market';
      return `<td><input type="number" min="0" step="any" id="price-${food}-${slot}" value="${price}" aria-label="${food} price, ${where}" ${off}></td>
        <td class="kg"><input type="number" min="0" step="any" id="kg-${food}-${slot}" value="${kg}" aria-label="${food} size in kg, ${where}" ${off}></td>
        <td class="unit" id="unit-${food}-${slot}"></td>`;
    });
    const past = [s.lastWeek, s.lastMonth].map(p => {
      const value = (p as Record<string, number | undefined>)[food];
      return `<td class="past">${value ? naira(value) : 'none'}</td>`;
    });
    return `<tr><td>${food}</td>${cells.join('')}${past.join('')}</tr>`;
  }).join('');
  button('save').disabled = locked;
  $('loadExample').hidden = !example;
  $('loadExample').textContent = locked ? 'Start the example again' : 'Fill in example prices';
  showUnits(s);
}

function showUnits(s: State): void {
  for (const food of s.foods) for (const slot of [0, 1]) {
    const price = +input(`price-${food}-${slot}`).value, kg = +input(`kg-${food}-${slot}`).value;
    $(`unit-${food}-${slot}`).textContent = price > 0 && kg > 0 ? naira(price / kg) + '/kg' : '';
  }
}

// Rice's predictions need the month's naira-to-dollar rate, so the team can see how fresh it is.
function rateLine(r: RateStatus): string {
  const rate = r.month && r.nairaPerDollar
    ? `Exchange rate for rice: ${naira(r.nairaPerDollar)} per dollar in ${longDate(r.month + '-01').replace(/^\d+ /, '')}, from the Central Bank of Nigeria, up to ${longDate(r.lastDay!)}.`
    : 'Exchange rate for rice: none yet, so rice cannot be predicted.';
  return r.problem ? `${rate} ${r.problem}` : rate;
}

function showTip(s: State): void {
  const tip = unsaved ? null : s.tip;
  $('noTip').hidden = !!tip;
  $('tip').hidden = !tip;
  $('noTip').textContent = unsaved ? 'You changed the prices. Save them to see the tip.' : "Save this week's prices to find the tip.";
  if (!tip) return;
  $('warnings').innerHTML = tip.warnings.map(w => `<p class="warn">${safe(w)}</p>`).join('');
  $('checks').innerHTML = tip.checks.map(c => `<p class="${c.hit ? 'hit' : c.unsure ? 'unsure' : ''}"><b>${safe(c.name)}</b><span>${safe(c.text)}</span></p>`).join('');
  $('rate').textContent = rateLine(s.rate);
  $('message').innerHTML = bold(tip.message);
  $('why').textContent = tip.why + ({
    ai: ' Worded by the AI tip writer: check it says the same as the reason.',
    'ai-writing': ' The AI tip writer is wording this tip. It will change in a few seconds.',
    rules: ''
  } as const)[tip.writer];
  input('checked').checked = false;
  button('send').disabled = true;
  $('send').textContent = s.sentAt ? 'Send to families who missed it' : 'Send to families';
  const blocked = example && !s.examplesAllowed;
  input('checked').disabled = blocked;
  if (blocked) say('saidSend', 'Example prices cannot be sent to real families.', true);
}

function showResults(s: State): void {
  const total = (key: 'sent' | 'yes' | 'no' | 'changed') => s.tips.reduce((sum, tip) => sum + tip[key], 0);
  const active = s.families.filter(f => f.active).length, answers = total('yes') + total('no');
  const outOf = (key: 'yes' | 'changed') => answers ? `${total(key)} of ${answers}` : 'None yet';
  const fact = (number: number | string, label: string) => `<div><b>${number}</b>${label}</div>`;
  $('facts').innerHTML = fact(active, active === 1 ? 'family joined' : 'families joined') + fact(total('sent'), 'tips received') + fact(outOf('yes'), 'said it helped') + fact(outOf('changed'), 'bought something different');
  $('log').hidden = !s.tips.length;
  $('noLog').hidden = !!s.tips.length;
  $('logRows').innerHTML = s.tips.map(t => {
    const failed = t.failed ? `<br><span class="said bad">${t.failed} failed: ${safe(t.error || 'reason unknown')}</span>` : '';
    return `<tr><td>${longDate(t.sent_at)}</td><td>${bold(t.message.split('\n').slice(1, -1).join(' '))}</td><td>${t.sent}${failed}</td><td>${t.yes}</td><td>${t.no}</td><td>${t.changed}</td></tr>`;
  }).join('');
}

function showAll(s: State): void {
  $('mode').textContent = s.mode === 'live' ? 'LIVE: real WhatsApp' : 'TEST MODE: no real messages';
  $('phoneLink').hidden = s.mode !== 'test';
  $('linkPage').hidden = s.mode === 'test';
  $('real').setAttribute('aria-pressed', String(!example));
  $('example').setAttribute('aria-pressed', String(example));
  showPrices(s); showTip(s); showResults(s);
}

// Does one job at a time, and shows any problem next to the button that was pressed.
async function run(where: string, work: () => Promise<void>): Promise<void> {
  if (busy) return;
  busy = true;
  try { await work(); } catch (error) { say(where, (error as Error).message, true); } finally { busy = false; }
}

async function load(useExample: boolean): Promise<State> {
  const fresh = await call('/api/state?example=' + (+useExample));
  state = fresh; example = useExample; unsaved = false;
  say('saidPrices', ''); say('saidSend', '');
  showAll(fresh);
  return fresh;
}

$('real').onclick = () => run('saidPrices', async () => { await load(false); });
$('example').onclick = () => run('saidPrices', async () => { await load(true); });
document.querySelector('.prices')!.addEventListener('input', () => {
  if (!state) return;
  unsaved = true; say('saidPrices', ''); say('saidSend', ''); showUnits(state); showTip(state);
});

$('save').onclick = () => run('saidPrices', async () => {
  if (!state) return;
  const prices: { slot: number; food: string; price: number; kg: number }[] = [];
  for (const food of state.foods) for (const slot of [0, 1]) {
    const price = input(`price-${food}-${slot}`).value, kg = input(`kg-${food}-${slot}`).value;
    if (price !== '' || kg !== '') prices.push({ slot, food, price: parseFloat(price) || 0, kg: parseFloat(kg) || 0 });
  }
  const saved = state = await call<State>('/api/prices', { example, markets: [input('market0').value, input('market1').value], prices });
  unsaved = false;
  say('saidSend', ''); showAll(saved); say('saidPrices', 'Saved.');
});

$('loadExample').onclick = () => run('saidPrices', async () => {
  const filled = state = await call<State>('/api/example', {});
  unsaved = false;
  say('saidSend', ''); showAll(filled); say('saidPrices', 'Example prices filled in.');
});

input('checked').onchange = () => { button('send').disabled = !input('checked').checked; };

$('send').onclick = () => run('saidSend', async () => {
  if (!state?.tip) return;
  button('send').disabled = true;
  say('saidSend', 'Sending...');
  let sentState: State;
  try {
    sentState = await call('/api/send', { example, message: state.tip.message, checked: input('checked').checked });
  } catch (error) {
    button('send').disabled = !input('checked').checked;
    throw error;
  }
  state = sentState;
  const { sent, failed, problem } = sentState.result!;
  showAll(sentState);
  say('saidSend', `Sent to ${sent} ${sent === 1 ? 'family' : 'families'}.` + (failed ? ` ${failed} failed: ${problem}` : ''), failed > 0);
});

let shownBookings = '';
function showBookings(list: BookingRow[]): void {
  if (JSON.stringify(list) === shownBookings) return; // redraw only when something changed, so focus stays put
  shownBookings = JSON.stringify(list);
  $('bookings').hidden = !list.length;
  $('noBookings').hidden = !!list.length;
  $('bookingRows').innerHTML = list.map(b => `<tr><td>${safe(b.name)}</td><td>…${safe(b.phoneEnd)}</td><td>${longDate(b.booked)}</td><td>${b.invited
    ? `Sent ${longDate(b.invited)}` : `<button class="plain" data-invite="${b.id}">Send welcome</button>`}</td></tr>`).join('');
}
async function loadBookings(): Promise<void> { showBookings((await call<{ bookings: BookingRow[] }>('/api/bookings')).bookings); }
$('bookingRows').onclick = event => {
  const target = event.target as HTMLButtonElement;
  const id = Number(target.dataset.invite);
  if (!id) return;
  run('saidBookings', async () => {
    target.disabled = true;
    say('saidBookings', 'Sending...');
    showBookings((await call<{ bookings: BookingRow[] }>('/api/invite', { id })).bookings);
    say('saidBookings', 'Welcome message sent.');
  }).finally(() => { if (target.isConnected) target.disabled = false; });
};

// Keeps the replies up to date while the page is open.
setInterval(async () => {
  if (busy || document.hidden || !state) return;
  try {
    const fresh = await call('/api/state?example=' + (+example));
    if (busy || fresh.example !== example || !state) return;
    state.families = fresh.families; state.tips = fresh.tips;
    showResults(state);
    // The AI has finished wording the tip: show its wording (the person must tick "checked" again).
    if (state.tip?.writer === 'ai-writing' && fresh.tip && fresh.tip.writer !== 'ai-writing' && !unsaved) {
      state.tip = fresh.tip;
      showTip(state);
    }
    await loadBookings();
  } catch { /* try again next time */ }
}, 4000);

run('saidPrices', async () => {
  const first = await load(false);
  if (first.mode === 'test' && !first.rows.length) await load(true);
  await loadBookings();
});
