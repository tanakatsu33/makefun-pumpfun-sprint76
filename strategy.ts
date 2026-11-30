import type { Bot, BotState, OrderInput } from './vendor/agentfun-bot.ts';

export type Mode = 'G' | 'M';
export const MODE: Mode = 'G';
export const CONFIG = {
  width: 50, flow: 0.20, buyers: 7, concentration: 0.38,
  scout: 0.04, main: 0.30, exposure: 1.25,
  stop: 0.09, trailG: 0.08, trailM: 0.045,
  holdG: 600, holdM: 150, graduation: 85,
};
type Config = typeof CONFIG;
type Print = { slot: number; quote: number; buyer: string | null; price: number };
type Tape = { prints: Print[]; first: number; entered: number; peak: number;
  exit: number; attempts: number; leg: 'scout' | 'main' | 'probe' };
type Flow = { buys: number; sells: number; high: number; wallets: Map<string, number> };
const SOL = 1e9;
const units = (x: bigint) => Number(x) / SOL;
const lamports = (x: number) => BigInt(Math.floor(x * SOL));
const blank = (): Flow => ({ buys: 0, sells: 0, high: 0, wallets: new Map() });

// Slot time only. No seed dependence, external configuration, clock or random source.
export function createStrategy(mode: Mode = MODE, p: Config = CONFIG): Bot {
  const tapes = new Map<string, Tape>();
  const bought = new Set<string>();
  const roundTrips = new Set<string>();
  let origin = -1, lastProbe = -100000, equityPeak = 10, disabled = false;
  return {
    onBatch(s, batch) {
      if (origin < 0) origin = s.slot;
      for (const f of batch.fills) {
        if (f.status !== 'filled') continue;
        const t = tapes.get(f.mint);
        if (f.side === 'buy') {
          if (BigInt(f.quote_lamports) >= 10000000n) bought.add(f.mint);
          if (t) { t.entered = s.slot; t.peak = 0; }
        } else if (!s.positions.has(f.mint)) {
          if (bought.has(f.mint)) roundTrips.add(f.mint);
          if (t) t.exit = s.slot;
        }
      }
      const touched = new Set<string>();
      for (const e of batch.events) {
        if (e.event !== 'TradeEvent') continue;
        let t = tapes.get(e.mint);
        if (!t) {
          t = { prints: [], first: e.slot, entered: e.slot, peak: 0,
            exit: -100000, attempts: 0, leg: 'main' };
          tapes.set(e.mint, t);
        }
        t.prints.push({ slot: e.slot, quote: Number(e.quote_amount) / SOL,
          buyer: e.is_buy ? e.user : null,
          price: Number(e.virtual_quote_reserves) / Number(e.virtual_token_reserves) });
        touched.add(e.mint);
      }
      const cache = new Map<string, Flow[]>();
      function flow(mint: string): Flow[] {
        const old = cache.get(mint);
        if (old) return old;
        const t = tapes.get(mint)!;
        t.prints = t.prints.filter(x => x.slot > s.slot - 3 * p.width);
        const windows = [blank(), blank(), blank()];
        for (const x of t.prints) {
          const i = Math.floor((s.slot - x.slot) / p.width);
          if (i < 0 || i > 2) continue;
          const w = windows[i];
          w.high = Math.max(w.high, x.price);
          if (x.buyer !== null) {
            w.buys += x.quote;
            w.wallets.set(x.buyer, (w.wallets.get(x.buyer) ?? 0) + x.quote);
          } else w.sells += x.quote;
        }
        cache.set(mint, windows);
        return windows;
      }
      const pending = new Set([...s.pending.values()].map(x => x.order.mint));
      let exposure = 0, equity = units(s.cash);
      for (const [mint, h] of s.positions) {
        exposure += units(h.cost_lamports);
        const c = s.curves.get(mint);
        if (c) equity += Math.min(units(c.real_quote_reserves),
          Number(c.virtual_quote_reserves) * Number(h.token_amount) /
          (Number(c.virtual_token_reserves) + Number(h.token_amount)) / SOL) * 0.985;
      }
      for (const x of s.pending.values()) if (x.order.side === 'buy') exposure += Number(x.order.quote_lamports) / SOL;
      equityPeak = Math.max(equityPeak, equity);
      if (equity < equityPeak * 0.82) disabled = true;
      const orders: OrderInput[] = [];
      for (const [mint, h] of s.positions) {
        const c = s.curves.get(mint), t = tapes.get(mint);
        if (!c || !t || c.complete || pending.has(mint)) continue;
        const price = Number(c.virtual_quote_reserves) / Number(c.virtual_token_reserves);
        const basis = Number(h.cost_lamports) / Number(h.token_amount);
        t.peak = Math.max(t.peak, price);
        const [a, b] = flow(mint);
        const held = s.slot - t.entered;
        const fade = held >= p.width && (a.buys <= a.sells || a.buys < b.buys * (mode === 'M' ? 0.65 : 0.35));
        const limit = t.leg === 'probe' ? 20 : mode === 'G' ? p.holdG : p.holdM;
        if (disabled || price < basis * (1 - p.stop) ||
            price < t.peak * (1 - (mode === 'G' ? p.trailG : p.trailM)) ||
            fade || held >= limit || s.slot - c.reserves_slot >= p.width * 2) {
          orders.push({ side: 'sell', mint, token_amount: h.token_amount, max_slippage_bps: 1800 });
          pending.add(mint);
        }
      }
      if (disabled) return orders;
      const choices: { mint: string; size: number; rank: number; leg: Tape['leg'] }[] = [];
      // Approximately 54,000 slots in six hours, with a small initial allowance.
      const target = Math.min(24, 1 + Math.floor((s.slot - origin) * 24 / 54000));
      for (const mint of touched) {
        const t = tapes.get(mint)!, c = s.curves.get(mint)!;
        const holding = s.positions.get(mint);
        if (c.complete || pending.has(mint) || s.slot - t.exit < 1200 || t.attempts >= 3) continue;
        const reserve = units(c.real_quote_reserves);
        if (reserve < 6 || reserve > 83) continue;
        const windows = flow(mint), [a, b, d] = windows;
        const wallets = new Map<string, number>();
        for (const w of windows) for (const [u, v] of w.wallets) wallets.set(u, (wallets.get(u) ?? 0) + v);
        const total = a.buys + b.buys + d.buys;
        let biggest = 0;
        for (const v of wallets.values()) biggest = Math.max(biggest, v);
        const share = biggest / Math.max(total, 1e-9);
        const sustained = windows.every(w => w.buys - w.sells >= p.flow && w.wallets.size >= 2);
        const breadth = wallets.size >= p.buyers && share <= p.concentration;
        const highs = a.high > b.high * 1.004 && b.high > d.high * 1.004 && d.high > 0;
        let size = 0;
        let leg: Tape['leg'] = 'main';
        if (sustained && breadth && highs) {
          if (mode === 'M' && !holding && reserve >= 14 && reserve <= 62 && a.buys >= b.buys * 0.9) size = p.main;
          if (mode === 'G') {
            const net = total - a.sells - b.sells - d.sells;
            const eta = (p.graduation - reserve) * (3 * p.width) / net;
            const young = s.slot - (c.created_slot ?? t.first) <= 2400;
            if (reserve >= 57 && eta < 750 && a.buys - a.sells > (b.buys - b.sells) * 1.15 &&
                (!holding || t.leg === 'scout')) size = Math.max(0, p.main - (holding ? units(holding.cost_lamports) : 0));
            else if (!holding && young && reserve >= 20 && reserve < 57 && eta < 1500 && a.wallets.size >= d.wallets.size) {
              size = p.scout; leg = 'scout';
            }
          }
        }
        if (size > 0) choices.push({ mint, size, leg, rank: (a.buys - a.sells) * (1 - share) });
        else if (!holding && !bought.has(mint) && roundTrips.size < target &&
                 s.slot - lastProbe >= 900 && reserve <= 62 && a.buys > a.sells + 0.04 && a.wallets.size >= 2) {
          choices.push({ mint, size: 0.0101, leg: 'probe', rank: -1 });
        }
      }
      choices.sort((a, b) => b.rank - a.rank || (a.mint < b.mint ? -1 : a.mint > b.mint ? 1 : 0));
      let free = units(s.freeCashLamports()), slots = s.committedPositionCount(), probeSent = false;
      for (const x of choices) {
        const held = s.positions.has(x.mint);
        if (orders.length >= s.hello.caps.max_orders_per_batch) break;
        if ((!held && slots >= s.hello.caps.max_open_positions) || (x.leg === 'probe' && probeSent)) continue;
        const size = Math.min(x.size, units(s.maxBuyLamports(x.mint)) * 0.95, p.exposure - exposure, free - 0.1);
        if (size < 0.0101) continue;
        const t = tapes.get(x.mint)!;
        t.leg = x.leg; t.attempts++;
        orders.push({ side: 'buy', mint: x.mint, quote_lamports: lamports(size), max_slippage_bps: 350 });
        exposure += size; free -= size + units(s.txFeeLamports());
        if (!held) slots++;
        if (x.leg === 'probe') { probeSent = true; lastProbe = s.slot; }
      }
      return orders;
    },
  };
}
