import { z } from 'zod';
import type { ApifyLimitsReader } from '../../../application/use-cases/get-apify-usage';

const LIMITS_URL = 'https://api.apify.com/v2/users/me/limits';
const TIMEOUT_MS = 4000;

const LimitsResponse = z.object({
  data: z.object({
    current: z.object({ monthlyUsageUsd: z.number().nonnegative() }),
    limits: z.object({ maxMonthlyUsageUsd: z.number().nonnegative() }),
  }),
});

/** Consulta el consumo mensual en Apify. El token va solo en la cabecera; nunca en la URL ni en logs. */
export const createApifyLimits =
  (token: string, fetchFn: typeof fetch = fetch): ApifyLimitsReader =>
  async () => {
    try {
      const res = await fetchFn(LIMITS_URL, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) return null;
      const parsed = LimitsResponse.safeParse(await res.json());
      return parsed.success
        ? {
            usageUsd: parsed.data.data.current.monthlyUsageUsd,
            limitUsd: parsed.data.data.limits.maxMonthlyUsageUsd,
          }
        : null;
    } catch {
      return null;
    }
  };
