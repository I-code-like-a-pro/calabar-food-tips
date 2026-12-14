// Reads the settings from the environment (or the .env file) and refuses to start if they are unsafe.
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const LIVE_KEYS = ['WHATSAPP_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_APP_SECRET', 'WHATSAPP_VERIFY_TOKEN'];

function loadConfig(env = process.env) {
  const get = name => (env[name] || '').trim();
  const mode = get('MODE') || 'test';
  if (mode !== 'test' && mode !== 'live') throw new Error('MODE must be "test" or "live".');

  const password = get('ADMIN_PASSWORD');
  if (mode === 'live') {
    const missing = LIVE_KEYS.filter(name => !get(name));
    if (missing.length) throw new Error(`MODE is "live", but these are empty in .env: ${missing.join(', ')}`);
    if (!password) throw new Error('MODE is "live", so ADMIN_PASSWORD is needed in .env.');
  }
  if (password && password.length < 10) throw new Error('ADMIN_PASSWORD must be at least 10 characters.');

  return {
    mode,
    password,
    port: Number(get('PORT')) || 3000,
    // Without a password, only this computer can open the team page.
    host: password ? '0.0.0.0' : '127.0.0.1',
    dataDir: path.resolve(ROOT, get('DATA_DIR') || 'data'),
    examplesAllowed: mode === 'test' || get('SEND_EXAMPLES_LIVE') === 'yes',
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

module.exports = { loadConfig, ROOT };
