import { describe, expect, it } from 'vitest';
import { createApifyLimits } from './apify-limits';

const json = (body: unknown, status = 200) =>
  (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe('createApifyLimits', () => {
  it('lee uso y tope del mes', async () => {
    const read = createApifyLimits(
      't',
      json({ data: { current: { monthlyUsageUsd: 1.5 }, limits: { maxMonthlyUsageUsd: 5 } } }),
    );
    expect(await read()).toEqual({ usageUsd: 1.5, limitUsd: 5 });
  });
  it('devuelve null si falla o la respuesta es rara', async () => {
    expect(await createApifyLimits('t', json({}, 500))()).toBeNull();
    expect(await createApifyLimits('t', json({ data: {} }))()).toBeNull();
    const boom = (async () => {
      throw new Error('x');
    }) as unknown as typeof fetch;
    expect(await createApifyLimits('t', boom)()).toBeNull();
  });
});
