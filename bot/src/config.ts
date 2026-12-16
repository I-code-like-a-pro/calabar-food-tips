// Reads the settings from the environment (or the .env file) and refuses to start if they are unsafe.
import path from 'node:path';

export const ROOT = path.join(import.meta.dirname, '..', '..');
const META_KEYS = ['WHATSAPP_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_APP_SECRET', 'WHATSAPP_VERIFY_TOKEN'];

export type Mode = 'test' | 'live';
// baileys: links to a WhatsApp number by QR code, like WhatsApp Web. meta: Meta's official WhatsApp Cloud API.
export type Provider = 'baileys' | 'meta';

export interface MetaKeys {
  token: string;
  phoneNumberId: string;
  appSecret: string;
  verifyToken: string;
  templateName: string;
  templateLang: string;
  apiVersion: string;
}

export interface Config {
  mode: Mode;
  provider: Provider;
  password: string;
  port: number;
  host: string;
  dataDir: string;
  examplesAllowed: boolean;
  // The public website, when it is on another address (e.g. https://techhyped.co). Its Book a demo form may call this server.
  websiteOrigin: string;
  // "yes" when a web server in front (like Litehost's) passes visitors on: their address is then read from X-Forwarded-For.
  trustProxy: boolean;
  // The backend: where families, prices and tips are kept. Empty = the temporary stand-in.
  backendUrl: string;
  backendKey: string; // the bot sends this to the backend
  botKey: string;     // the backend sends this to the bot, to send messages through it
  whatsapp: MetaKeys;
}

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const get = (name: string) => (env[name] || '').trim();
  const mode = get('MODE') || 'test';
  if (mode !== 'test' && mode !== 'live') throw new Error('MODE must be "test" or "live".');
  const provider = get('WHATSAPP_PROVIDER') || 'baileys';
  if (provider !== 'baileys' && provider !== 'meta') throw new Error('WHATSAPP_PROVIDER must be "baileys" or "meta".');

  const password = get('ADMIN_PASSWORD');
  if (mode === 'live') {
    const missing = provider === 'meta' ? META_KEYS.filter(name => !get(name)) : [];
    if (missing.length) throw new Error(`WHATSAPP_PROVIDER is "meta", but these are empty in .env: ${missing.join(', ')}`);
    if (!password) throw new Error('MODE is "live", so ADMIN_PASSWORD is needed in .env.');
  }
  if (password && password.length < 10) throw new Error('ADMIN_PASSWORD must be at least 10 characters.');

  let websiteOrigin = '';
  if (get('WEBSITE_ORIGIN')) {
    let site: URL;
    try { site = new URL(get('WEBSITE_ORIGIN')); } catch { throw new Error('WEBSITE_ORIGIN is not a web address.'); }
    if (site.protocol !== 'https:') throw new Error('WEBSITE_ORIGIN must start with https://');
    websiteOrigin = site.origin;
  }

  const backendUrl = get('BACKEND_URL'), backendKey = get('BACKEND_KEY'), botKey = get('BOT_KEY');
  if (backendUrl) {
    let url: URL;
    try {
      url = new URL(backendUrl);
    } catch {
      throw new Error('BACKEND_URL is not a web address.');
    }
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) throw new Error('BACKEND_URL must start with https:// (http:// only for this computer).');
    if (!backendKey) throw new Error('BACKEND_URL is set, so BACKEND_KEY is needed in .env.');
    if (mode === 'live' && !botKey) throw new Error('BACKEND_URL is set, so BOT_KEY is needed in .env. The backend uses it to send tips through the bot.');
  }
  for (const [name, value] of [['BACKEND_KEY', backendKey], ['BOT_KEY', botKey]]) {
    if (value && value.length < 20) throw new Error(`${name} must be at least 20 characters.`);
  }

  return {
    mode,
    provider,
    password,
    port: Number(get('PORT')) || 3000,
    // Without a password, only this computer can open the team page.
    host: password ? '0.0.0.0' : '127.0.0.1',
    dataDir: path.resolve(ROOT, get('DATA_DIR') || 'data'),
    examplesAllowed: mode === 'test' || get('SEND_EXAMPLES_LIVE') === 'yes',
    websiteOrigin,
    trustProxy: get('TRUST_PROXY') === 'yes',
    backendUrl,
    backendKey,
    botKey,
    whatsapp: {
      token: get('WHATSAPP_TOKEN'),
      phoneNumberId: get('WHATSAPP_PHONE_NUMBER_ID'),
      appSecret: get('WHATSAPP_APP_SECRET'),
      verifyToken: get('WHATSAPP_VERIFY_TOKEN'),
      templateName: get('WHATSAPP_TEMPLATE_NAME'),
      templateLang: get('WHATSAPP_TEMPLATE_LANG') || 'en',
      apiVersion: get('WHATSAPP_API_VERSION') || 'v26.0'
    }
  };
}
