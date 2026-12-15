// Types for rules.js. rules.js stays JavaScript because the tip page loads it straight into the browser.
declare namespace rules {
  interface Measured { price?: number; kg?: number }
  // history: price per kg for each month, oldest first, this month last. The model needs at least this month and last.
  interface MonthPrice { month: string; perKg: number }
  interface FoodPrices { name: string; a: Measured; b: Measured; last?: number; month?: number; history?: MonthPrice[] }
  interface Check { name: string; hit: boolean; unsure?: boolean; text: string }
  type TipKind = 'predict' | 'swap' | 'market' | 'rise' | 'none' | 'empty';
  interface Decided { kind: TipKind; message: string; why: string; checks: Check[]; rows: unknown[] }
  // model.json, made by train.py
  interface Model {
    monthsAhead: number; sure: number; trust: number; minTries: number; foods: string[]; trusted: string[];
    record: Record<string, { right: number; tries: number }>;
    scaler: { mean: number[]; scale: number[] };
    networks: { weights: number[][]; bias: number[] }[][];
    checks: { features: number[]; chance: number }[];
    [more: string]: unknown;
  }
  interface Settings {
    model: Model | null;
    usualRiceToGarri: number; swapAbove: number; cheaperBy: number; roseBy: number;
  }
}

declare const rules: {
  SETTINGS: rules.Settings;
  decideTip(foods: rules.FoodPrices[], markets: string[], settings?: rules.Settings): rules.Decided;
  fullMessage(tip: rules.Decided, date: string, example: boolean): string;
};

export = rules;
