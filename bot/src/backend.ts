// =====================================================================================
//  THE BACKEND CONTRACT, seen from the bot.
//  The bot stores nothing about families. It asks the backend, through these six calls.
//  BACKEND-CONTRACT.md explains them for the backend developer.
//
//  BACKEND_URL set in .env  -> the real backend, over HTTP (createHttpBackend below).
//  BACKEND_URL empty        -> the temporary stand-in in stand-in-backend/, for testing and the demo.
// =====================================================================================

// A family's WhatsApp address: a phone number, or a WhatsApp ID such as 2348012345678@s.whatsapp.net or 1234@lid.
export type Address = string;
// YES, NO, and the answer to "Did you buy something different?" (1 = changed, 2 = not changed).
export type Answer = 'yes' | 'no' | 'changed' | 'not-changed';

export interface Backend {
  // Called for every message. Notes the time for a family that has joined. Saves nothing for anyone else.
  seen(address: Address): Promise<{ joined: boolean }>;
  join(address: Address): Promise<'joined' | 'already'>;
  // Leaving deletes the family's address.
  stop(address: Address): Promise<'stopped' | 'not-joined'>;
  // The newest tip that has gone out, or null. The backend notes that this family has now seen it.
  latestTip(address: Address): Promise<string | null>;
  answer(address: Address, answer: Answer): Promise<'saved' | 'nothing-to-answer' | 'yes-first'>;
  // WhatsApp could not deliver a message the bot sent. Only Meta reports this.
  failed(messageId: string, error: string): Promise<void>;
}

type Fetcher = (url: string, options: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) =>
  Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

// Talks to the real backend: POST <BACKEND_URL>/bot/<call>, JSON in and out, with "Authorization: Bearer <BACKEND_KEY>".
export function createHttpBackend(url: string, key: string, fetcher: Fetcher = fetch): Backend {
  const base = url.replace(/\/+$/, '');

  async function call(name: string, body: object): Promise<Record<string, unknown>> {
    let response;
    try {
      response = await fetcher(`${base}/bot/${name}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10000)
      });
    } catch (error) {
      throw new Error(`The backend did not answer /bot/${name}: ${error instanceof Error ? error.message : error}`);
    }
    const answer = await response.json().catch(() => null);
    if (!response.ok) throw new Error(`The backend refused /bot/${name}: status ${response.status}`);
    if (!answer || typeof answer !== 'object') throw new Error(`The backend gave no JSON for /bot/${name}`);
    return answer as Record<string, unknown>;
  }

  // Refuses an answer the contract does not allow, so mistakes show up at once.
  function pick<T extends string>(name: string, value: unknown, allowed: readonly T[]): T {
    if (!allowed.includes(value as T)) throw new Error(`The backend gave an unexpected result for /bot/${name}: ${JSON.stringify(value)}`);
    return value as T;
  }

  return {
    async seen(address) {
      const { joined } = await call('seen', { address });
      if (typeof joined !== 'boolean') throw new Error('The backend gave no "joined" for /bot/seen');
      return { joined };
    },
    async join(address) {
      return pick('join', (await call('join', { address })).result, ['joined', 'already'] as const);
    },
    async stop(address) {
      return pick('stop', (await call('stop', { address })).result, ['stopped', 'not-joined'] as const);
    },
    async latestTip(address) {
      const { message } = await call('latest-tip', { address });
      if (message !== null && typeof message !== 'string') throw new Error('The backend gave no "message" for /bot/latest-tip');
      return message;
    },
    async answer(address, answer) {
      return pick('answer', (await call('answer', { address, answer })).result, ['saved', 'nothing-to-answer', 'yes-first'] as const);
    },
    async failed(messageId, error) {
      await call('failed', { messageId, error });
    }
  };
}
