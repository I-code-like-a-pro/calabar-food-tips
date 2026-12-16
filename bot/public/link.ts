// Shows whether the bot is linked to WhatsApp, and the QR code to scan when it is not.
const $ = (id: string) => document.getElementById(id)!;

type LinkState = 'test' | 'starting' | 'scan' | 'reconnecting' | 'ready' | 'connected';
interface Link { state: LinkState; number?: string; qrSvg?: string }

const LINK: Partial<Record<LinkState, string>> = {
  test: 'Test mode: no real WhatsApp. Messages go to the test phone.',
  starting: 'Starting WhatsApp...',
  scan: 'Link the bot to its WhatsApp number. On that phone, open WhatsApp, go to Settings, then Linked devices, then Link a device, and scan this code.',
  reconnecting: 'The connection to WhatsApp dropped. Trying again...',
  ready: "Connected through Meta's WhatsApp Cloud API.",
};

async function checkLink(): Promise<void> {
  let link: Link;
  try {
    const response = await fetch('/api/whatsapp');
    if (response.status === 401) { location.href = '/login'; return; }
    link = (await response.json()) as Link;
  } catch {
    setTimeout(checkLink, 5000);
    return;
  }
  const done = ['connected', 'ready', 'test'].includes(link.state);
  $('link').classList.toggle('ok', done);
  $('linkText').textContent = link.state === 'connected' ? `Linked to WhatsApp number +${link.number}. Families can message it now.` : LINK[link.state] || '';
  $('testLink').hidden = link.state !== 'test';
  $('qr').hidden = !link.qrSvg;
  if (link.qrSvg) $('qr').innerHTML = link.qrSvg; // made by the bot's own server from WhatsApp's code
  if (link.state !== 'test') setTimeout(checkLink, done ? 30000 : 3000);
}
checkLink();

export {};
