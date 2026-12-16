// Starts the bot: npm start
import fs from 'node:fs';
import path from 'node:path';
import { loadConfig, ROOT, type Config } from './config.ts';
import { createHttpBackend, type Backend } from './backend.ts';
import { createWhatsApp } from './whatsapp.ts';
import { createApp, type Extra } from './server.ts';

const envFile = path.join(ROOT, '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

let config: Config;
try {
  config = loadConfig();
} catch (error) {
  console.error('Cannot start: ' + (error instanceof Error ? error.message : error));
  process.exit(1);
}

const whatsapp = createWhatsApp(config);
let backend: Backend, extra: Extra | undefined, closeBackend = () => {};

if (config.backendUrl) {
  backend = createHttpBackend(config.backendUrl, config.backendKey);
} else {
  // No real backend yet: use the temporary stand-in. Delete these lines and stand-in-backend/ once the real one is ready.
  const standIn = await import('../../stand-in-backend/src/start.ts');
  // The naira-to-dollar rate from the Central Bank of Nigeria, checked every 6 hours, so rice can be predicted.
  const { RateBook } = await import('../../model/rates.ts');
  const rates = new RateBook(path.join(config.dataDir, 'ngn-usd-daily.json'));
  rates.start();
  ({ backend, extra, close: closeBackend } = standIn.start(config, whatsapp, undefined, rates));
}

const server = createApp(config, whatsapp, backend, extra);
server.listen(config.port, config.host, () => {
  console.log(`Cort bot is running in ${config.mode.toUpperCase()} mode.`);
  console.log(config.backendUrl ? `Backend: ${new URL(config.backendUrl).origin}` : 'Backend: the temporary stand-in (BACKEND_URL is empty).');
  if (extra?.files['/']) console.log(`Team page:  http://localhost:${config.port}`);
  if (config.mode === 'test') console.log(`Test phone: http://localhost:${config.port}/phone`);
  else if (config.provider === 'baileys') console.log(`Link WhatsApp: open http://localhost:${config.port}/link and scan the QR code with the bot’s phone (Settings > Linked devices > Link a device).`);
});

whatsapp.start?.().catch(error => console.error('WhatsApp did not start:', error instanceof Error ? error.message : error));

// Close cleanly on Ctrl+C, so the WhatsApp login is saved.
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    await whatsapp.stop?.();
    server.close();
    closeBackend();
    process.exit(0);
  });
}
