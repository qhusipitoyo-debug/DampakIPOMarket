// Simple calendar gates (BLACKOUT/CAUTION) for pair signals.
// Dates are ISO strings; extend as real events are known.
const EVENTS = [
  { date: '2026-12-24', kind: 'BLACKOUT' },
  { date: '2026-12-25', kind: 'BLACKOUT' },
];
const CAUTION = [];
export function isBlocked(pairKey) {
  // pairKey like "BTC/ETH"; check the last close date of the pair
  const today = new Date().toISOString().slice(0, 10);
  const ev = EVENTS.find(e => e.date === today);
  return ev ? ev.kind : (CAUTION.length ? CAUTION[0] : null);
}
export function calendarGaps() { return { EVENTS, CAUTION }; }
