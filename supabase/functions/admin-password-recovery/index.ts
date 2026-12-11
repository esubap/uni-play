// Supabase Edge Function: admin-password-recovery
// Allows an authorized Admin or Super Admin to trigger an official password recovery email
// without ever returning or exposing the user's password, recovery token, or private email.
//
// Deploy with: supabase functions deploy admin-password-recovery

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

    const authHeader = req.headers.get('Authorization') ?? '';
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing authorization header' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: authData, error: userErr } = await callerClient.auth.getUser();
    if (userErr || !authData.user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    const { data: callerProfile } = await adminClient
      .from('profiles')
      .select('role, status')
      .eq('id', authData.user.id)
      .single();

    if (
      !callerProfile ||
      callerProfile.status !== 'active' ||
      !['admin', 'super_admin'].includes(callerProfile.role)
    ) {
      return new Response(JSON.stringify({ error: 'Forbidden: admin role required' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const body = await req.json();
    const targetUserId = typeof body?.targetUserId === 'string' ? body.targetUserId : '';
    const redirectTo = typeof body?.redirectTo === 'string' ? body.redirectTo : undefined;

    if (!targetUserId) {
      return new Response(JSON.stringify({ error: 'targetUserId is required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: targetAuth, error: targetErr } =
      await adminClient.auth.admin.getUserById(targetUserId);

    if (targetErr || !targetAuth.user?.email) {
      return new Response(JSON.stringify({ error: 'Target user email not found' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const publicClient = createClient(supabaseUrl, anonKey);
    const { error: resetErr } = await publicClient.auth.resetPasswordForEmail(
      targetAuth.user.email,
      redirectTo ? { redirectTo } : undefined
    );

    if (resetErr) {
      return new Response(JSON.stringify({ error: resetErr.message }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    await adminClient.from('admin_logs').insert({
      actor_id: authData.user.id,
      action: 'password_recovery_initiated',
      target_user_id: targetUserId,
      details: { initiated_by_admin: true },
    });

    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error) {
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : 'Server error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
