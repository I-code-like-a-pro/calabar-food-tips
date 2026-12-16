// What the bot says back when a family writes to it. Everything it needs to remember is kept by the backend.
import type { Answer, Backend } from './backend.ts';

export const TEXT = {
  welcome: 'Welcome to *Cort*.\nOne free food tip a week, to help your family afford the food it needs.\n\nReply *JOIN* to start. You can reply *STOP* at any time.\nWe keep your number and your answers, only to run this service.',
  joined: 'You have joined. You will get one tip a week.\n\nReply *TIP* to see the latest tip.\nReply *STOP* to leave.',
  already: 'You have already joined. Reply *TIP* to see the latest tip.',
  stopped: 'You have left, and we have deleted your number. You will get no more tips.\nReply *JOIN* if you want to come back.',
  notJoined: 'You are not on our list, so you will get no tips from us.',
  help: 'You can reply:\n*TIP* to see the latest tip\n*YES* or *NO* to say if it helped\n*STOP* to leave',
  noTip: 'There is no tip yet this week. We will send it when it is ready.',
  nothingToAnswer: 'You have no tip to answer yet. We will send one soon.',
  helped: 'Thank you. Did you buy something different because of the tip?\nReply *1* for yes or *2* for no.',
  notHelped: 'Thank you for telling us. It helps us do better.',
  saved: 'Thank you. We have saved your answer.',
  textOnly: 'Sorry, I can only read text messages. Reply *HELP* to see what you can send.',
  sorry: 'Sorry, something went wrong on our side. Please try again later.'
} as const;

export type Command = 'join' | 'tip' | 'help' | 'yes' | 'no' | '1' | '2' | 'stop' | 'other';

// Turns a message like "Yes o!" into one command. Longer sentences are not guessed at.
export function readCommand(text: string | null | undefined): Command {
  const words = String(text || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean);
  if (!words.length || words.length > 4) return 'other';
  if (words.some(w => ['stop', 'leave', 'unsubscribe'].includes(w))) return 'stop';
  const first = words[0];
  if (['join', 'start'].includes(first)) return 'join';
  if (['tip', 'tips'].includes(first)) return 'tip';
  if (['help', 'menu'].includes(first)) return 'help';
  if (words.length <= 2 && ['yes', 'yea', 'yeah', 'y'].includes(first)) return 'yes';
  if (words.length <= 2 && ['no', 'nope', 'n'].includes(first)) return 'no';
  if (words.length === 1 && (first === '1' || first === '2')) return first;
  return 'other';
}

const ANSWERS = { yes: 'yes', no: 'no', 1: 'changed', 2: 'not-changed' } as const satisfies Record<string, Answer>;
const THANKS: Record<Answer, string> = { yes: TEXT.helped, no: TEXT.notHelped, changed: TEXT.saved, 'not-changed': TEXT.saved };

// Returns the reply to one message. text is null for photos, voice notes and so on.
export async function reply(backend: Backend, address: string, text: string | null): Promise<string> {
  const command = readCommand(text);
  const { joined } = await backend.seen(address);

  if (!joined) {
    if (command === 'stop') return TEXT.notJoined;
    if (command !== 'join') return TEXT.welcome;
    return (await backend.join(address)) === 'joined' ? TEXT.joined : TEXT.already;
  }

  if (text === null) return TEXT.textOnly;
  if (command === 'stop') {
    await backend.stop(address);
    return TEXT.stopped;
  }
  if (command === 'join') return TEXT.already;
  if (command === 'tip') return (await backend.latestTip(address)) ?? TEXT.noTip;

  if (command === 'yes' || command === 'no' || command === '1' || command === '2') {
    const answer = ANSWERS[command];
    const result = await backend.answer(address, answer);
    if (result === 'nothing-to-answer') return TEXT.nothingToAnswer;
    if (result === 'yes-first') return TEXT.help; // 1 or 2 only make sense after YES
    return THANKS[answer];
  }
  return TEXT.help;
}
