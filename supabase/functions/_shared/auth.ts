import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.4';

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

/**
 * Confirma que a requisição vem de um usuário autenticado com papel "admin".
 * Retorna null quando autorizado, ou a Response de erro a ser devolvida.
 */
export async function requireAdmin(req: Request): Promise<Response | null> {
  const authHeader = req.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    return jsonResponse({ success: false, error: 'not_authenticated' }, 401);
  }

  const userClient = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_ANON_KEY')!,
    {
      global: { headers: { Authorization: authHeader } },
      auth: { autoRefreshToken: false, persistSession: false },
    },
  );

  const { data: userInfo } = await userClient.auth.getUser();
  const authUserId = userInfo.user?.id;
  if (!authUserId) {
    return jsonResponse({ success: false, error: 'not_authenticated' }, 401);
  }

  const { data: profile, error: profErr } = await userClient
    .from('profiles')
    .select('id')
    .eq('auth_user_id', authUserId)
    .maybeSingle();
  if (profErr || !profile?.id) {
    return jsonResponse({ success: false, error: 'profile_not_found' }, 403);
  }

  const { data: isAdmin } = await userClient.rpc('has_role_text' as any, {
    _user_id: profile.id,
    _role_text: 'admin',
  });
  if (!isAdmin) {
    return jsonResponse({ success: false, error: 'forbidden' }, 403);
  }

  return null;
}

/** Gera uma senha temporária aleatória (16 caracteres, com maiúscula, minúscula, dígito e símbolo). */
export function generateTempPassword(length = 16): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnpqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%&*?';
  const all = upper + lower + digits + symbols;

  const pick = (set: string) => {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return set[buf[0] % set.length];
  };

  const chars = [pick(upper), pick(lower), pick(digits), pick(symbols)];
  while (chars.length < length) chars.push(pick(all));

  // Embaralha (Fisher-Yates) para não deixar as classes em posição fixa
  for (let i = chars.length - 1; i > 0; i--) {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    const j = buf[0] % (i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}
