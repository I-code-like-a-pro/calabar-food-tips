// Small helpers for the web server.
import type { IncomingMessage } from 'node:http';

const MAX_BODY = 256 * 1024;

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export type Body = Record<string, unknown>;
export type Route = (request: { url: URL; body: Body }) => unknown;

export function readBody(request: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const parts: Buffer[] = [];
    let size = 0;
    request.on('data', (part: Buffer) => {
      size += part.length;
      if (size <= MAX_BODY) return parts.push(part);
      request.pause();
      reject(new HttpError(413, 'Too much data.'));
    });
    request.on('end', () => resolve(Buffer.concat(parts)));
    request.on('error', reject);
  });
}

export function parseJson(buffer: Buffer): unknown {
  try {
    return JSON.parse(buffer.toString('utf8'));
  } catch {
    throw new HttpError(400, 'That was not valid JSON.');
  }
}

export function readObject(buffer: Buffer): Body {
  const parsed = parseJson(buffer);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new HttpError(400, 'Send a JSON object.');
  return parsed as Body;
}

export const errorText = (error: unknown) => String(error instanceof Error ? error.message : error).slice(0, 200);
