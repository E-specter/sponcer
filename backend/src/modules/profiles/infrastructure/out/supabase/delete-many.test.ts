import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { createSupabaseProfileRepository } from './supabase-adapters';

describe('deleteMany (supabase)', () => {
  it('borra los perfiles y purga las notificaciones huérfanas en la misma operación', async () => {
    const calls: string[] = [];
    const client = {
      from: () => ({
        delete: () => ({ in: async () => (calls.push('delete'), { data: null, error: null }) }),
      }),
      rpc: vi.fn(async (fn: string) => (calls.push(fn), { data: 3, error: null })),
    } as unknown as SupabaseClient;
    await createSupabaseProfileRepository(client).deleteMany(['a']);
    expect(calls).toEqual(['delete', 'purge_orphan_notifications']);
  });

  it('sin ids no hace nada', async () => {
    const rpc = vi.fn();
    await createSupabaseProfileRepository({
      from: () => ({}),
      rpc,
    } as unknown as SupabaseClient).deleteMany([]);
    expect(rpc).not.toHaveBeenCalled();
  });
});
