// Shows the foods Cort predicts (garri and rice today), read from the trained model.
import { useEffect, useState } from 'react';

// Foods the team collects prices for in Calabar. A trusted food outside this list is skipped,
// because families would get no tip on it.
const COLLECTED = ['rice', 'garri', 'beans', 'yam', 'onions'];
const NEUTRAL = "We predict only the foods our model has proved itself on. We'll tell you which ones when you join.";

type Model = {
  trusted?: unknown; record?: Record<string, { right?: unknown; tries?: unknown }>;
  bars?: Record<string, unknown>; sure?: unknown; monthsAhead?: unknown;
};
type Predicted = { food: string; right: number; tries: number; bar: number | null };

async function getJson(url: string): Promise<Model> {
  const res = await fetch(url, { headers: { Accept: 'application/json' }, cache: 'no-cache' });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return (await res.json()) as Model;
}

// Every trusted, collected food with its record and its bar, best record first.
export function predictedFoods(model: Model | null): Predicted[] {
  if (!model || !Array.isArray(model.trusted) || !model.record || typeof model.record !== 'object') return [];
  const out: Predicted[] = [];
  for (const name of model.trusted) {
    const food = String(name).toLowerCase();
    const rec = COLLECTED.includes(food) ? model.record[food] : undefined;
    if (!rec) continue;
    const right = Number(rec.right), tries = Number(rec.tries);
    if (!Number.isFinite(right) || !Number.isFinite(tries) || tries <= 0 || right < 0 || right > tries) continue;
    const bar = Number(model.bars?.[food] ?? model.sure);
    out.push({ food, right, tries, bar: Number.isFinite(bar) && bar > 0 && bar <= 1 ? bar : null });
  }
  return out.sort((a, b) => b.right / b.tries - a.right / a.tries);
}

const title = (food: string) => food[0].toUpperCase() + food.slice(1);

export function FoodCard() {
  const [model, setModel] = useState<Model | null | undefined>(undefined);

  useEffect(() => {
    getJson('/model/model.json')
      .catch(() => getJson('../model/model.json'))
      .then(setModel, () => setModel(null));
  }, []);

  const foods = model === undefined ? [] : predictedFoods(model);
  const months = Number(model?.monthsAhead);

  return (
    <section className="food-card" aria-labelledby="food-title">
      <h2 id="food-title" className="food-title">Which foods we predict</h2>
      <div aria-live="polite">
        {model === undefined ? (
          <p className="food-loading">Checking which foods we predict…</p>
        ) : !foods.length ? (
          <p className="food-neutral">{NEUTRAL}</p>
        ) : (
          <>
            <p className="food-name">
              We predict {foods.map((f, i) => (
                <span key={f.food}>{i > 0 && (i === foods.length - 1 ? ' and ' : ', ')}<strong>{title(f.food)}</strong></span>
              ))}
            </p>
            <ul className="food-facts">
              {foods.map(f => (
                <li key={f.food}>
                  {title(f.food)}: right {Math.floor((f.right / f.tries) * 10)} times in 10 when tested on past prices
                  {f.bar !== null && `, and we predict only when the model is at least ${Math.round(f.bar * 100)}% sure`}
                </li>
              ))}
              {Number.isFinite(months) && months > 0 && <li>Predicts about {months} month{months === 1 ? '' : 's'} ahead</li>}
            </ul>
            <p className="food-note">Every prediction can be wrong. We always say so.</p>
          </>
        )}
      </div>
    </section>
  );
}
