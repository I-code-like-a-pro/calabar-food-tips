// Shows the food Cort predicts best, read from the trained model.
import { useEffect, useState } from 'react';

// Foods the team collects prices for in Calabar. A trusted food outside this
// list (for example maize) is skipped, because families would get no tip on it.
const COLLECTED = ['rice', 'garri', 'beans', 'yam', 'onions'];
const NEUTRAL = "We start with the food our model predicts best. We'll tell you which one when you join.";

type Model = { trusted?: unknown; record?: Record<string, { right?: unknown; tries?: unknown }>; monthsAhead?: unknown };
type Best = { food: string; right: number; tries: number };

async function getJson(url: string): Promise<Model> {
  const res = await fetch(url, { headers: { Accept: 'application/json' }, cache: 'no-cache' });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return (await res.json()) as Model;
}

// The trusted, collected food with the best record, or null.
export function bestFood(model: Model | null): Best | null {
  if (!model || !Array.isArray(model.trusted) || !model.record || typeof model.record !== 'object') return null;
  let best: (Best & { score: number }) | null = null;
  for (const name of model.trusted) {
    const food = String(name).toLowerCase();
    const rec = COLLECTED.includes(food) ? model.record[food] : undefined;
    if (!rec) continue;
    const right = Number(rec.right), tries = Number(rec.tries);
    if (!Number.isFinite(right) || !Number.isFinite(tries) || tries <= 0 || right < 0 || right > tries) continue;
    const score = right / tries;
    if (!best || score > best.score) best = { food, right, tries, score };
  }
  return best;
}

export function FoodCard() {
  const [model, setModel] = useState<Model | null | undefined>(undefined);

  useEffect(() => {
    getJson('/model/model.json')
      .catch(() => getJson('../model/model.json'))
      .then(setModel, () => setModel(null));
  }, []);

  const best = model === undefined ? null : bestFood(model);
  const months = Number(model?.monthsAhead);

  return (
    <section className="food-card" aria-labelledby="food-title">
      <h2 id="food-title" className="food-title">Which food we predict</h2>
      <div aria-live="polite">
        {model === undefined ? (
          <p className="food-loading">Checking which food we predict best…</p>
        ) : !best ? (
          <p className="food-neutral">{NEUTRAL}</p>
        ) : (
          <>
            <p className="food-name">
              We are starting with <strong>{best.food[0].toUpperCase() + best.food.slice(1)}</strong>
            </p>
            <ul className="food-facts">
              <li>Right {Math.floor((best.right / best.tries) * 10)} times in 10 when tested on past prices</li>
              {Number.isFinite(months) && months > 0 && <li>Predicts about {months} month{months === 1 ? '' : 's'} ahead</li>}
            </ul>
            <p className="food-note">Every prediction can be wrong. We always say so.</p>
          </>
        )}
      </div>
    </section>
  );
}
