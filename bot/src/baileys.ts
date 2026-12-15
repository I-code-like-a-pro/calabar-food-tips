// WhatsApp through Baileys (https://github.com/WhiskeySockets/Baileys).
// The bot links to a WhatsApp number the same way WhatsApp Web does: scan the QR code on the team page once.
// No Meta keys, no template and no webhook, so the bot can even run on a laptop.
//
// Baileys is not made or approved by WhatsApp. WhatsApp can block a number that uses it,
// so use a number kept only for the bot, never someone's personal number.
// The login is kept in data/whatsapp-login. Anyone with that folder can use the number: never share or upload it.
import fs from 'node:fs';
import type { ConnectionState, UserFacingSocketConfig, WAMessage, WAMessageContent, WASocket } from 'baileys';
import type { Incoming, LinkStatus, WhatsApp } from './whatsapp.ts';

// The parts of Baileys we use. Tests pass in a pretend version.
export type BaileysLib = Pick<typeof import('baileys'), 'default' | 'useMultiFileAuthState' | 'DisconnectReason' | 'normalizeMessageContent'>;

const NOT_A_PERSON = /@(g\.us|broadcast|newsletter)$/; // groups, status updates and channels
const MEDIA = ['imageMessage', 'videoMessage', 'audioMessage', 'documentMessage', 'stickerMessage', 'locationMessage', 'contactMessage', 'ptvMessage'] as const;

// Turns what Baileys gives us into a message from a family, or null for anything we should not answer.
export function readMessage(m: WAMessage, normalize: (content: WAMessageContent | null | undefined) => WAMessageContent | undefined): Incoming | null {
  const id = m.key.id, address = m.key.remoteJid;
  if (!id || !address || m.key.fromMe || NOT_A_PERSON.test(address) || !m.message) return null;
  const content = normalize(m.message);
  if (!content) return null;
  const text = content.conversation ?? content.extendedTextMessage?.text ?? null;
  if (text !== null) return { id, phone: address, text };
  // Photos, voice notes and so on get a polite "text only" reply. Reactions, edits and receipts get nothing.
  return MEDIA.some(kind => content[kind]) ? { id, phone: address, text: null } : null;
}

// Baileys talks a lot. Keep only real problems, and never log messages or numbers.
const quiet = {
  level: 'error',
  child: () => quiet,
  trace() {}, debug() {}, info() {}, warn() {},
  error: (_details: unknown, message?: string) => console.error('WhatsApp (Baileys):', message || 'a problem happened')
};

const sleep = (ms: number) => new Promise(done => setTimeout(done, ms));

export function createBaileys(folder: string, load: () => Promise<BaileysLib> = () => import('baileys'), pauseMs = 3000): WhatsApp {
  let socket: WASocket | null = null;
  let handler: ((message: Incoming) => Promise<void>) | null = null;
  let stopped = false;
  let lastSent = 0;
  const status: LinkStatus = { provider: 'baileys', state: 'starting', qr: null, number: null };

  function again(ms: number) {
    setTimeout(() => {
      if (!stopped) connect().catch(failed);
    }, ms).unref();
  }
  function failed(error: unknown) {
    console.error('WhatsApp (Baileys) could not connect:', error instanceof Error ? error.message : error);
    status.state = 'reconnecting';
    again(10000);
  }

  async function connect() {
    const lib = await load();
    const { state, saveCreds } = await lib.useMultiFileAuthState(folder);
    const config: UserFacingSocketConfig = {
      auth: state,
      logger: quiet,
      markOnlineOnConnect: false, // so the phone that owns the number still gets notifications
      syncFullHistory: false,
      getMessage: async () => undefined
    };
    const sock = lib.default(config);
    socket = sock;
    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', (update: Partial<ConnectionState>) => {
      if (update.qr) {
        status.state = 'scan';
        status.qr = update.qr;
      }
      if (update.connection === 'open') {
        status.state = 'connected';
        status.qr = null;
        status.number = sock.user?.id?.split(/[:@]/)[0] || null;
      }
      if (update.connection === 'close') {
        socket = null;
        const code = (update.lastDisconnect?.error as { output?: { statusCode?: number } } | undefined)?.output?.statusCode;
        if (code === lib.DisconnectReason.loggedOut) {
          // Unlinked from the phone: forget the old login and show a new QR code.
          fs.rmSync(folder, { recursive: true, force: true });
          status.number = null;
          status.state = 'starting';
        } else {
          status.state = 'reconnecting';
        }
        // After the QR code is scanned, WhatsApp asks for a restart straight away.
        again(code === lib.DisconnectReason.restartRequired ? 0 : 3000);
      }
    });

    sock.ev.on('messages.upsert', async ({ messages, type }) => {
      if (type !== 'notify' || !handler) return; // 'append' is old history, not new messages
      for (const m of messages) {
        const message = readMessage(m, lib.normalizeMessageContent);
        if (message) await handler(message).catch(error => console.error('Could not answer a message:', error instanceof Error ? error.message : error));
      }
    });
  }

  async function sendText(phone: string, text: string) {
    if (!socket || status.state !== 'connected') throw new Error('WhatsApp is not linked yet. Scan the QR code on the team page.');
    const sent = await socket.sendMessage(phone, { text });
    return sent?.key.id || undefined;
  }

  return {
    sendText,
    // A short pause between families, so WhatsApp does not take the tips for spam.
    // There is no 24-hour rule here: this works like a normal phone.
    async sendTip(phone, text) {
      const wait = lastSent + pauseMs - Date.now();
      if (wait > 0) await sleep(wait);
      lastSent = Date.now();
      return sendText(phone, text);
    },
    verify: () => null,
    isGenuine: () => false,
    read: () => ({ messages: [], failures: [] }),
    listen(newHandler) {
      handler = newHandler;
    },
    async start() {
      stopped = false;
      await connect();
    },
    async stop() {
      stopped = true;
      socket?.end(undefined);
      socket = null;
    },
    status: () => ({ ...status })
  };
}
