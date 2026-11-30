import type { Bot, BotState, OrderInput } from './vendor/agentfun-bot.ts';

export interface Params {
  mode: 'G' | 'M';
  window: number;
  minFlow: number;
  minBuyers: number;
  maxWalletShare: number;
  scoutSize: number;
  mainSize: number;
  stop: number;
  trail: number;
  hold: number;
  exposure: number;
}
export const PARAMS: Params = {
  mode: 'G', window: 40, minFlow: 0.25, minBuyers: 6,
  maxWalletShare: 0.42, scoutSize: 0.035, mainSize: 0.32,
  stop: 0.10, trail: 0.065, hold: 450, exposure: 1.5,
};
interface Tick { slot: number; buy: number; sell: number; user: string; price: number; reserve: number }
interface Track { ticks: Tick[]; first: number; peak: number; entered: number; probe: boolean; lastExit: number; attempts: number }
interface Window { buy: number; sell: number; buyers: Set<string>; high: number; wallets: Map<string, number> }
const empty = (): Window => ({ buy: 0, sell: 0, buyers: new Set(), high: 0, wallets: new Map() });
const sol = (n: bigint) => Number(n) / 1e9;
const amount = (n: number) => BigInt(Math.floor(n * 1e9));

// No external inputs: every signal and timeout derives exclusively from replay slots.
export function createStrategy(p: Params): Bot {
  const tracks = new Map<string, Track>();
  const traded = new Set<string>();
  const completed = new Set<string>();
  let start = -1;
  let nextProbe = -1;
  let peakEquity = 10;
  let halted = false;
  return {
    onBatch(s, batch) {
      if (start < 0) { start = s.slot; nextProbe = start + 1800; }
      for (const f of batch.fills) {
        if (f.status !== 'filled') continue;
        const t = tracks.get(f.mint);
        if (f.side === 'buy') {
          traded.add(f.mint);
          if (t) { t.entered = s.slot; t.peak = 0; }
        } else if (!s.positions.has(f.mint)) {
          if (traded.has(f.mint)) completed.add(f.mint);
          if (t) { t.lastExit = s.slot; t.peak = 0; }
        }
      }
      const touched = new Set<string>();
      for (const e of batch.events) {
        if (e.event !== 'TradeEvent') continue;
        let t = tracks.get(e.mint);
        if (!t) {
          t = { ticks: [], first: s.slot, peak: 0, entered: s.slot, probe: false, lastExit: -1000000, attempts: 0 };
          tracks.set(e.mint, t);
        }
        const q = Number(e.quote_amount) / 1e9;
        t.ticks.push({ slot: s.slot, buy: e.is_buy ? q : 0, sell: e.is_buy ? 0 : q,
          user: e.user, price: Number(e.virtual_quote_reserves) / Number(e.virtual_token_reserves),
          reserve: Number(e.real_quote_reserves) / 1e9 });
        touched.add(e.mint);
      }
      const pending = new Set([...s.pending.values()].map(x => x.order.mint));
      const orders: OrderInput[] = [];
      let exposure = 0;
      let equity = sol(s.cash);
      for (const [mint, h] of s.positions) {
        exposure += sol(h.cost_lamports);
        const c = s.curves.get(mint);
        if (!c) continue;
        // Constant-product liquidation approximation, including conservative curve fees.
        const value = Math.min(sol(c.real_quote_reserves),
          Number(c.virtual_quote_reserves) * Number(h.token_amount) /
          (Number(c.virtual_token_reserves) + Number(h.token_amount)) / 1e9) * 0.9875;
        equity += value;
      }
      for (const x of s.pending.values()) if (x.order.side === 'buy') exposure += Number(x.order.quote_lamports) / 1e9;
      peakEquity = Math.max(peakEquity, equity);
      if (equity < peakEquity * 0.80) halted = true;
      const summaries = new Map<string, Window[]>();
      const summarize = (mint: string, t: Track): Window[] => {
        const cached = summaries.get(mint);
        if (cached) return cached;
        t.ticks = t.ticks.filter(x => x.slot > s.slot - p.window * 3);
        const ws = [empty(), empty(), empty()]; // newest first, disjoint windows
        for (const x of t.ticks) {
          const i = Math.floor((s.slot - x.slot) / p.window);
          if (i > 2) continue;
          const w = ws[i];
          w.buy += x.buy; w.sell += x.sell; w.high = Math.max(w.high, x.price);
          if (x.buy > 0) { w.buyers.add(x.user); w.wallets.set(x.user, (w.wallets.get(x.user) ?? 0) + x.buy); }
        }
        summaries.set(mint, ws);
        return ws;
      };
      for (const [mint, h] of s.positions) {
        const t = tracks.get(mint), c = s.curves.get(mint);
        if (!t || !c || pending.has(mint) || c.complete) continue;
        const price = Number(c.virtual_quote_reserves) / Number(c.virtual_token_reserves);
        t.peak = Math.max(t.peak, price);
        const entry = Number(h.cost_lamports) / Number(h.token_amount);
        const [a, b] = summarize(mint, t);
        const age = s.slot - t.entered;
        const fade = age > p.window && (a.buy < b.buy * 0.45 || a.sell > a.buy * 1.05);
        const stop = price < entry * (1 - p.stop);
        const trail = price < t.peak * (1 - p.trail);
        const stale = s.slot - c.reserves_slot > p.window * 2;
        if (halted || stop || trail || fade || stale || age >= (t.probe ? 24 : p.hold)) {
          orders.push({ side: 'sell', mint, token_amount: h.token_amount, max_slippage_bps: 1800 });
        }
      }
      if (halted) return orders.slice(0, s.hello.caps.max_orders_per_batch);
      const candidates: { mint: string; size: number; rank: number; probe: boolean }[] = [];
      for (const mint of touched) {
        const t = tracks.get(mint)!, c = s.curves.get(mint)!;
        if (c.complete || pending.has(mint) || s.positions.has(mint) ||
            s.slot - t.lastExit < 900 || t.attempts >= 3) continue;
        const reserve = sol(c.real_quote_reserves);
        if (reserve < 4 || reserve > 83) continue;
        const ws = summarize(mint, t), [a, b, d] = ws;
        const buyers = new Set<string>();
        const wallets = new Map<string, number>();
        for (const w of ws) for (const [u, v] of w.wallets) { buyers.add(u); wallets.set(u, (wallets.get(u) ?? 0) + v); }
        const total = a.buy + b.buy + d.buy;
        const concentration = Math.max(0, ...wallets.values()) / Math.max(total, 1e-9);
        const sustained = ws.every(w => w.buy - w.sell >= p.minFlow && w.buyers.size >= 2);
        const highs = a.high > b.high * 1.003 && b.high > d.high * 1.003 && d.high > 0;
        const spread = buyers.size >= p.minBuyers && concentration <= p.maxWalletShare;
        let size = 0;
        if (sustained && highs && spread) {
          if (p.mode === 'M' && reserve >= 12 && reserve <= 65 && a.buy >= b.buy * 0.8) {
            size = p.mainSize;
          }
          if (p.mode === 'G') {
            const age = s.slot - (c.created_slot ?? t.first);
            const rate = (total - a.sell - b.sell - d.sell) / (3 * p.window);
            const projection = (85 - reserve) / Math.max(rate, 1e-9);
            if (reserve >= 58 && projection < 900 && a.buy - a.sell > (b.buy - b.sell) * 1.1) size = p.mainSize;
            else if (reserve >= 18 && reserve < 58 && age < 1800 && projection < 1800 && a.buyers.size >= d.buyers.size) size = p.scoutSize;
          }
        }
        if (size > 0) candidates.push({ mint, size, rank: (a.buy - a.sell) * (1 - concentration), probe: false });
        else if (completed.size < 24 && s.slot >= nextProbe && !traded.has(mint) && reserve >= 6 && reserve <= 65 &&
                 a.buy > a.sell + 0.02 && a.buyers.size >= 2) {
          candidates.push({ mint, size: 0.0101, rank: -1, probe: true });
        }
      }
      candidates.sort((a, b) => b.rank - a.rank || a.mint.localeCompare(b.mint, 'en'));
      let free = sol(s.freeCashLamports());
      let count = s.committedPositionCount();
      let sentProbe = false;
      for (const x of candidates) {
        if (orders.length >= s.hello.caps.max_orders_per_batch || count >= s.hello.caps.max_open_positions) break;
        if (x.probe && sentProbe) continue;
        const size = Math.min(x.size, sol(s.maxBuyLamports(x.mint)) * 0.95, p.exposure - exposure, free - 0.05);
        if (size < 0.0101) continue;
        const t = tracks.get(x.mint)!;
        t.probe = x.probe; t.attempts++;
        orders.push({ side: 'buy', mint: x.mint, quote_lamports: amount(size), max_slippage_bps: 400 });
        exposure += size; free -= size + sol(s.txFeeLamports()); count++;
        if (x.probe) { sentProbe = true; nextProbe = s.slot + 1800; }
      }
      return orders;
    },
  };
}
