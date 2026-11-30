import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BotState, PROTOCOL } from './vendor/agentfun-bot.ts';
import type { Hello, Batch, TradeEventRecord, OrderInput } from './vendor/agentfun-bot.ts';
import { createStrategy } from './strategy.ts';

const mint = '11111111111111111111111111111111';
function state() {
  return new BotState({ type: 'hello', protocol: PROTOCOL, seed: '1',
    capital: { lamports: '10000000000' }, latency_slots: 2,
    caps: { max_open_positions: 5, max_order_bps_of_real_reserve: 100,
      max_orders_per_batch: 16, shorts: false, leverage: false },
    fees: { protocol_bps_fallback: 95, creator_bps_fallback: 30,
      base_fee_lamports: '5000', priority_fee_lamports: '100000', failed_tx_bps: 200 },
  } as Hello);
}
function batch(slot: number, reserve: number, concentrated = false): Batch {
  const bucket = slot / 50;
  const events = Array.from({ length: 4 }, (_, i) => ({
    event: 'TradeEvent', mint, slot, chain_seq: bucket * 4 + i,
    user: concentrated ? 'whale' : `buyer-${bucket}-${i}`, is_buy: true,
    quote_amount: bucket === 2 ? '800000000' : '500000000',
    virtual_quote_reserves: String((88 + bucket) * 1e9),
    virtual_token_reserves: '1000000000000',
    real_quote_reserves: String(reserve * 1e9), real_token_reserves: '500000000000',
  } as TradeEventRecord));
  return { type: 'batch', seq: bucket, slot, events, marks: [], fills: [],
    account: { cash_lamports: '10000000000', positions: [] } };
}
function scenario(mode: 'G' | 'M', concentrated = false) {
  const s = state(), bot = createStrategy(mode);
  const logs: OrderInput[][] = [];
  for (const slot of [0, 50, 100]) {
    const b = batch(slot, mode === 'G' ? 60 : 30, concentrated);
    s.applyBatch(b);
    // Test callbacks are synchronous; SDK itself permits asynchronous bots.
    logs.push(bot.onBatch(s, b) as OrderInput[]);
  }
  return { s, bot, logs };
}
for (const mode of ['G', 'M'] as const) {
  test(`${mode} requires three confirmed windows and enters an offensive leg`, () => {
    const { logs } = scenario(mode);
    assert.equal(logs[1].length, 0);
    assert.equal(logs[2].length, 1);
    assert.equal(logs[2][0].side, 'buy');
    assert.equal((logs[2][0] as { quote_lamports: bigint }).quote_lamports, 200000000n);
  });
  test(`${mode} rejects a single dominating buyer`, () => {
    assert.deepEqual(scenario(mode, true).logs, [[], [], []]);
  });
  test(`${mode} replays identical actions`, () => {
    assert.deepEqual(scenario(mode).logs, scenario(mode).logs);
  });
}
test('pending entry prevents duplicate orders', () => {
  const { s, bot, logs } = scenario('G');
  s.recordOrders(s.toOrders(logs[2]));
  const b = batch(100, 60);
  s.applyBatch(b);
  assert.deepEqual(bot.onBatch(s, b), []);
});
