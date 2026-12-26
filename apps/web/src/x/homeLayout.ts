/** Which widgets Home shows, in what order, size and look. Pure: no imports, so node tests can load it. */
export type Size = 's' | 'w' | 't';
export type Look = 'ember' | 'dusk' | 'plain' | 'photo';
export interface Item { id: string; size: Size; look: Look }
export interface Spec { name: string; group: string; about: string; sizes: Size[]; look: Look; photo?: true }

const metric = (name: string, group: string, about: string, look: Look): Spec => ({ name, group, about, sizes: ['s', 'w', 't'], look });
export const WIDGETS: Record<string, Spec> = {
  day: { name: 'Your day', group: 'Today', about: 'Readiness, advice and what changed', sizes: ['t', 'w'], look: 'photo', photo: true },
  quick: { name: 'Quick log', group: 'Today', about: 'Meal, check-in, sleep or session in one tap', sizes: ['s', 'w'], look: 'dusk' },
  week: { name: 'Your week', group: 'Today', about: 'Seven days side by side', sizes: ['w'], look: 'plain' },
  consistency: { name: 'Consistency', group: 'Today', about: 'Five weeks of days you recorded', sizes: ['s', 'w'], look: 'ember' },
  recovery: metric('Recovery', 'Recovery', 'How ready your body looks', 'ember'),
  hrv: metric('HRV', 'Recovery', 'Heart rate variability', 'dusk'),
  rhr: metric('Resting heart rate', 'Recovery', 'Lowest steady heart rate', 'ember'),
  balance: { name: 'Load balance', group: 'Recovery', about: 'Strain against recovery, day by day', sizes: ['s', 'w'], look: 'dusk' },
  sleep: { ...metric('Sleep', 'Sleep', 'Hours and stages last night', 'photo'), sizes: ['w', 't', 's'], photo: true },
  debt: { name: 'Sleep debt', group: 'Sleep', about: 'Hours short of your goal this week', sizes: ['s', 'w'], look: 'dusk' },
  deep: metric('Deep sleep', 'Sleep', 'Physical recovery overnight', 'dusk'),
  rem: metric('REM sleep', 'Sleep', 'Memory and learning', 'dusk'),
  efficiency: metric('Sleep efficiency', 'Sleep', 'Time asleep while in bed', 'dusk'),
  strain: metric('Strain', 'Activity', 'Load on your heart today', 'ember'),
  steps: metric('Steps', 'Activity', 'Steps counted today', 'ember'),
  active: metric('Active energy', 'Activity', 'Energy burned by moving', 'ember'),
  hr: metric('Heart rate', 'Heart and lungs', 'Average across the day', 'ember'),
  spo2: metric('Blood oxygen', 'Heart and lungs', 'Overnight oxygen level', 'dusk'),
  resp: metric('Respiratory rate', 'Heart and lungs', 'Breaths per minute asleep', 'dusk'),
  calories: { name: 'Calories', group: 'Body and food', about: 'Eaten, burned and macros', sizes: ['t', 'w', 's'], look: 'photo', photo: true },
  weight: { name: 'Weight', group: 'Body and food', about: 'Slide to log today’s weight', sizes: ['s', 'w'], look: 'plain' },
  train: { name: 'Train now', group: 'Training', about: 'Start live or analyse a video', sizes: ['w', 't', 's'], look: 'photo', photo: true },
  dial: { name: 'Training week', group: 'Training', about: 'Training days, streak and form', sizes: ['s', 'w'], look: 'ember' },
  bests: { name: 'Personal bests', group: 'Training', about: 'Your top measured results', sizes: ['s', 't', 'w'], look: 'ember', photo: true },
  report: { name: 'Latest report', group: 'Training', about: 'Your last assessment', sizes: ['s', 'w'], look: 'plain' },
  progress: { name: 'Progress', group: 'Training', about: 'Sessions over two weeks', sizes: ['s', 'w'], look: 'ember' },
  demo: { name: 'Demo of the day', group: 'Training', about: 'A movement in 3D', sizes: ['s', 'w', 't'], look: 'dusk' },
};

export const PRESETS: Record<string, string[]> = {
  Balanced: ['day', 'recovery', 'hrv', 'sleep', 'strain', 'rhr', 'train', 'steps', 'hr', 'calories', 'week', 'dial', 'weight', 'balance', 'debt', 'quick', 'consistency', 'demo', 'report'],
  Recovery: ['day', 'recovery', 'hrv', 'sleep', 'rhr', 'debt', 'week', 'balance', 'deep', 'rem', 'spo2', 'resp', 'efficiency'],
  Training: ['train', 'dial', 'strain', 'day', 'bests', 'recovery', 'steps', 'active', 'week', 'report', 'progress', 'demo', 'consistency'],
};

export const newItem = (id: string): Item => ({ id, size: WIDGETS[id]!.sizes[0]!, look: WIDGETS[id]!.look });
export const preset = (name: string) => PRESETS[name]!.map(newItem);
/** Photos need room beside the numbers, so small tiles do not offer one. */
export const looksFor = (id: string, size: Size): Look[] => [...(WIDGETS[id]!.photo && size !== 's' ? ['photo' as const] : []), 'ember', 'dusk', 'plain'];

/** The next size or look after the current one; a look that the new size cannot show falls back to a tint. */
export function step(item: Item, what: 'size' | 'look'): Item {
  const next = <T,>(xs: T[], x: T) => xs[(xs.indexOf(x) + 1) % xs.length]!;
  if (what === 'look') return { ...item, look: next(looksFor(item.id, item.size), item.look) };
  const size = next(WIDGETS[item.id]!.sizes, item.size), looks = looksFor(item.id, size);
  return { ...item, size, look: looks.includes(item.look) ? item.look : looks[0]! };
}

export function moveTo(items: Item[], id: string, to: number): Item[] {
  const item = items.find((x) => x.id === id);
  if (!item || to < 0 || to >= items.length) return items;
  const rest = items.filter((x) => x.id !== id);
  return [...rest.slice(0, to), item, ...rest.slice(to)];
}

/** Reads a saved layout, dropping anything unknown. `old` is the earlier format, which could only reorder and remove six signals. */
export function readLayout(saved: unknown, old?: unknown): Item[] {
  if (Array.isArray(saved)) {
    const seen = new Set<string>();
    return saved.flatMap((raw: Partial<Item> | null) => {
      const id = raw?.id;
      if (typeof id !== 'string' || !Object.hasOwn(WIDGETS, id) || seen.has(id)) return [];
      seen.add(id);
      const base = newItem(id), size = WIDGETS[id]!.sizes.includes(raw!.size!) ? raw!.size! : base.size, looks = looksFor(id, size);
      return [{ id, size, look: looks.includes(raw!.look!) ? raw!.look! : looks[0]! }];
    });
  }
  const removed = (old as { removed?: unknown } | null)?.removed;
  return preset('Balanced').filter((x) => !(Array.isArray(removed) && removed.includes(x.id)));
}
