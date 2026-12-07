export const MAX_WON = 1_000_000_000;
export function parseWon(value: string): number | null {
  if (!value.trim()) return null;
  if (!/^\d+$/.test(value.trim())) throw new Error('Enter a whole won amount from 0 to 1,000,000,000.');
  const amount = Number(value);
  if (!Number.isSafeInteger(amount) || amount > MAX_WON) throw new Error('Enter a whole won amount from 0 to 1,000,000,000.');
  return amount;
}
export function formatWon(amount: number) { return `₩${amount.toLocaleString('en-US')}`; }
export function costLabel(amount?: number | null) {
  return amount == null ? 'Cost unknown' : amount === 0 ? 'Free' : `${formatWon(amount)} estimated`;
}
export function summarizeCosts(places: { cost_won?: number | null }[]) {
  return places.reduce((total, place) => ({
    known: total.known + (place.cost_won ?? 0),
    unknown: total.unknown + (place.cost_won == null ? 1 : 0),
  }), { known: 0, unknown: 0 });
}

export function stopCostFromForm(fields: { get(name: string): unknown }): number | null {
  const kind = fields.get('cost_kind');
  if (kind === 'unknown') return null;
  if (kind === 'free') return 0;
  if (kind !== 'estimated') throw new Error('Choose a cost type.');
  const amount = parseWon(String(fields.get('cost_won') ?? ''));
  if (amount == null || amount === 0) throw new Error('Enter a positive estimate, or choose Free or Unknown.');
  return amount;
}
