import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.4';
import { corsHeaders, generateTempPassword, jsonResponse, requireAdmin } from '../_shared/auth.ts';

type ResetBody = {
  email?: string;
  username?: string;
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ success: false, error: 'method_not_allowed' }, 405);
  }

  try {
    // Apenas administradores autenticados podem resetar senhas
    const denied = await requireAdmin(req);
    if (denied) return denied;

    const adminClient = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
      { auth: { autoRefreshToken: false, persistSession: false } },
    );

    // Ler payload
    const body = (await req.json().catch(() => ({}))) as ResetBody;
    const targetEmail = (body.email || '').toLowerCase().trim();
    const targetUsername = (body.username || '').toLowerCase().trim();
    if (!targetEmail && !targetUsername) {
      return new Response(JSON.stringify({ success: false, error: 'missing_target' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    // Descobrir userId e profileId do alvo
    let targetUserId: string | null = null;
    let targetProfileId: string | null = null;

    if (targetEmail) {
      const { data: prof } = await adminClient
        .from('profiles')
        .select('id, auth_user_id')
        .eq('email', targetEmail)
        .maybeSingle();
      
      targetProfileId = prof?.id || null;
      targetUserId = prof?.auth_user_id || null;

      if (!targetUserId) {
        let page = 1;
        while (!targetUserId && page < 100) {
          const { data: pageData } = await adminClient.auth.admin.listUsers({ page, perPage: 1000 });
          if (!pageData || pageData.users.length === 0) break;
          const found = pageData.users.find((u: any) => (u.email || '').toLowerCase() === targetEmail);
          if (found) {
            targetUserId = found.id;
            break;
          }
          page++;
        }
      }

      if (!targetUserId) {
        return new Response(JSON.stringify({ success: false, error: 'user_not_found' }), { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
    } else if (targetUsername) {
      const { data: prof } = await adminClient
        .from('profiles')
        .select('id, auth_user_id')
        .eq('username', targetUsername)
        .maybeSingle();
      targetProfileId = prof?.id || null;
      targetUserId = prof?.auth_user_id || null;
    }

    if (!targetUserId) {
      return new Response(JSON.stringify({ success: false, error: 'user_not_found' }), { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    // Atualizar senha no Auth
    const tempPassword = generateTempPassword();
    const { error: updErr } = await adminClient.auth.admin.updateUserById(targetUserId, { password: tempPassword });
    if (updErr) {
      return new Response(JSON.stringify({ success: false, error: updErr.message }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    // Marcar que deve trocar senha
    if (targetProfileId) {
      await adminClient.rpc('update_profile_password_flag' as any, { _profile_id: targetProfileId, _must_change: true });
    }

    return new Response(JSON.stringify({ success: true, tempPassword }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  } catch (error: any) {
    return new Response(JSON.stringify({ success: false, error: error?.message || 'unknown_error' }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }
});

