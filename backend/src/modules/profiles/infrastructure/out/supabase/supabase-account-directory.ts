import type { SupabaseClient } from '@supabase/supabase-js';
import { unwrap } from '../../../../../shared/supabase/unwrap';
import type { AccountDirectory } from '../../../application/ports/out/account-directory';

// shortcut: lista hasta 1000 usuarios por llamada (demo local); con más usuarios paginar o consultar por correo.
const PER_PAGE = 1000;

export const createSupabaseAccountDirectory = (supabase: SupabaseClient): AccountDirectory => {
  const users = async () => {
    const { data, error } = await supabase.auth.admin.listUsers({ page: 1, perPage: PER_PAGE });
    if (error) throw new Error(`profiles/account-directory: ${error.message}`);
    return data.users.filter((u): u is typeof u & { email: string } => !!u.email);
  };
  return {
    async findByEmail(email) {
      const wanted = email.trim().toLowerCase();
      const user = (await users()).find((u) => u.email.toLowerCase() === wanted);
      if (!user) return null;
      const account = unwrap(
        await supabase
          .from('accounts')
          .select('account_kind')
          .eq('user_id', user.id)
          .maybeSingle<{ account_kind: 'company' | 'influencer' }>(),
      );
      const company = unwrap(
        await supabase
          .from('companies')
          .select('id')
          .eq('owner_user_id', user.id)
          .maybeSingle<{ id: string }>(),
      );
      return {
        userId: user.id,
        email: user.email,
        kind: account?.account_kind ?? null,
        companyId: company?.id ?? null,
      };
    },
    async emailsOf(userIds) {
      const wanted = new Set(userIds);
      return new Map((await users()).filter((u) => wanted.has(u.id)).map((u) => [u.id, u.email]));
    },
  };
};
