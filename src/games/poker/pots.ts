/**
 * Side-pot construction. Input: total chips each player put in this hand, and which players
 * are still in (not folded). Output: pots from the main pot outward, each with the players
 * eligible to win it. Uncalled chips should be refunded before calling this.
 */
export interface Pot {
  amount: number;
  eligible: string[];
}

export function buildPots(contrib: Record<string, number>, live: string[]): Pot[] {
  const levels = [...new Set(live.map((p) => contrib[p] ?? 0).filter((c) => c > 0))].sort((a, b) => a - b);
  const pots: Pot[] = [];
  let prev = 0;
  const everyone = Object.keys(contrib);
  for (const level of levels) {
    let amount = 0;
    for (const p of everyone) {
      const c = contrib[p] ?? 0;
      amount += Math.max(0, Math.min(c, level) - Math.min(c, prev));
    }
    const eligible = live.filter((p) => (contrib[p] ?? 0) >= level);
    if (amount > 0) {
      const last = pots[pots.length - 1];
      if (last && sameSet(last.eligible, eligible)) last.amount += amount;
      else pots.push({ amount, eligible });
    }
    prev = level;
  }
  // chips from folded players above the highest live level (rare) join the last pot
  let leftover = 0;
  for (const p of everyone) leftover += Math.max(0, (contrib[p] ?? 0) - prev);
  if (leftover > 0) {
    if (pots.length) pots[pots.length - 1].amount += leftover;
    else pots.push({ amount: leftover, eligible: [...live] });
  }
  return pots;
}

/** Returns the uncalled amount to give back to the single biggest contributor (or null). */
export function uncalledRefund(contrib: Record<string, number>): { player: string; amount: number } | null {
  const entries = Object.entries(contrib).sort((a, b) => b[1] - a[1]);
  if (entries.length === 0) return null;
  const [top, second] = entries;
  const secondAmt = second ? second[1] : 0;
  if (top[1] > secondAmt) return { player: top[0], amount: top[1] - secondAmt };
  return null;
}

function sameSet(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((x) => b.includes(x));
}

/** Split an amount between winners; odd chips go to winners in the given priority order. */
export function splitPot(amount: number, winnersInOrder: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  const share = Math.floor(amount / winnersInOrder.length);
  let rem = amount - share * winnersInOrder.length;
  for (const w of winnersInOrder) {
    out[w] = share + (rem > 0 ? 1 : 0);
    if (rem > 0) rem--;
  }
  return out;
}
