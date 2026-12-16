// The test phone: a pretend WhatsApp chat with the bot, for test mode only.
const $ = (id: string) => document.getElementById(id)!;
const input = (id: string) => document.getElementById(id) as HTMLInputElement;
const safe = (text: string) => text.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c as '&' | '<' | '>']);
const bold = (text: string) => safe(text).replace(/\*(.+?)\*/g, '<b>$1</b>');
interface Message { from_bot: number | boolean; text: string }
let phone = 1, shown: string | null = null;

$('who').innerHTML = [1, 2, 3].map(n => `<button data-n="${n}">Phone ${n}</button>`).join('');
$('quick').innerHTML = ['Hi', 'JOIN', 'TIP', 'YES', 'NO', '1', '2', 'STOP'].map(t => `<button type="button">${t}</button>`).join('');

function show(messages: Message[]): void {
  const html = messages.map(m => `<p class="${m.from_bot ? '' : 'mine'}">${bold(m.text)}</p>`).join('') || '<p>Press "Hi" to start.</p>';
  if (html !== shown) {
    $('list').innerHTML = shown = html;
    $('list').scrollTop = $('list').scrollHeight;
  }
  document.querySelectorAll<HTMLButtonElement>('#who button').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.n) === phone)));
}

// With text: sends it. Without: just looks for new messages.
async function refresh(text?: string): Promise<void> {
  const asked = phone, name = 'test-phone-' + asked;
  try {
    const response = text
      ? await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone: name, text }) })
      : await fetch('/api/chat?phone=' + name);
    if (response.status === 401) { location.href = '/login'; return; }
    const answer = (await response.json()) as { error?: string; messages: Message[] };
    $('said').textContent = response.ok ? '' : answer.error || '';
    if (response.ok && asked === phone) show(answer.messages);
  } catch {
    $('said').textContent = 'No connection to the server.';
  }
}

$('who').onclick = event => {
  const n = (event.target as HTMLElement).dataset.n;
  if (!n) return;
  phone = Number(n);
  shown = null;
  refresh();
};
$('quick').onclick = event => {
  const target = event.target as HTMLElement;
  if (target.tagName === 'BUTTON') refresh(target.textContent || '');
};
($('form') as HTMLFormElement).onsubmit = event => {
  event.preventDefault();
  const text = input('text').value.trim();
  if (!text) return;
  input('text').value = '';
  refresh(text);
};
setInterval(() => { if (!document.hidden) refresh(); }, 1500);
refresh();

export {};
