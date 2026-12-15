// Signing in to the bot's pages with ADMIN_PASSWORD.
// Sessions are signed with the password, so changing it signs everyone out.
import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { HttpError, type Body } from './http.ts';

const SESSION_HOURS = 12;

// Compares two secrets without giving away how much of them matched.
export const same = (a: string, b: string): boolean => {
  const hash = (value: string) => crypto.createHash('sha256').update(String(value)).digest();
  return crypto.timingSafeEqual(hash(a), hash(b));
};

// For programs that call the bot (the backend): "Authorization: Bearer <key>".
export function hasKey(request: IncomingMessage, key: string): boolean {
  const given = /^Bearer (.+)$/.exec(request.headers.authorization || '')?.[1] || '';
  return !!key && same(given, key);
}

export function createSignIn(password: string) {
  const sign = (text: string) => crypto.createHmac('sha256', 'calabar-food-tips:' + password).update(text).digest('hex');
  let wrongTries: number[] = [];

  return {
    signedIn(request: IncomingMessage): boolean {
      if (!password) return true; // only this computer can reach the pages then, see config.ts
      const cookie = /(?:^|;\s*)session=([^;]+)/.exec(request.headers.cookie || '');
      const [until = '', mark = ''] = (cookie?.[1] || '').split('.');
      return !!mark && same(mark, sign(until)) && Number(until) > Date.now();
    },

    login(request: IncomingMessage, response: ServerResponse, body: Body): void {
      wrongTries = wrongTries.filter(time => time > Date.now() - 10 * 60 * 1000);
      if (wrongTries.length >= 10) throw new HttpError(429, 'Too many wrong tries. Wait 10 minutes.');
      if (!password || !same(typeof body.password === 'string' ? body.password : '', password)) {
        wrongTries.push(Date.now());
        throw new HttpError(401, 'Wrong password.');
      }
      const until = String(Date.now() + SESSION_HOURS * 3600 * 1000);
      const secure = request.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
      response.setHeader('Set-Cookie', `session=${until}.${sign(until)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_HOURS * 3600}${secure}`);
    }
  };
}
