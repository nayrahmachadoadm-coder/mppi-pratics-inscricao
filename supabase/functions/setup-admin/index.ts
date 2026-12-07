// DESATIVADA por segurança.
//
// Esta função criava a conta de administrador inicial com credenciais fixas
// gravadas no código e podia ser chamada sem autenticação. O administrador já
// existe; novos administradores devem ser criados pelo painel do Supabase
// (Authentication > Users) e promovidos via SQL (register_admin / user_roles).
//
// Mantida apenas como stub para que um `supabase functions deploy` substitua a
// versão vulnerável publicada. O ideal é removê-la de vez:
//   supabase functions delete setup-admin
import { corsHeaders, jsonResponse } from '../_shared/auth.ts';

Deno.serve((req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }
  return jsonResponse({ success: false, error: 'gone' }, 410);
});
