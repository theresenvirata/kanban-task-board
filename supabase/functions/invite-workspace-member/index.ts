import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function respond(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }
  if (request.method !== 'POST') {
    return respond(405, { error: 'Use POST to invite a workspace member.' })
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return respond(500, { error: 'The invite function is missing Supabase environment settings.' })
  }

  // Use the caller's session for workspace reads; reserve the admin client for invitation writes.
  const authorization = request.headers.get('Authorization')
  if (!authorization) return respond(401, { error: 'Sign in before inviting a member.' })

  const callerClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
  })
  const adminClient = createClient(supabaseUrl, serviceRoleKey)
  const { data: { user }, error: authError } = await callerClient.auth.getUser()
  if (authError || !user) return respond(401, { error: 'Your session is invalid. Sign in again.' })

  let body: { workspaceId?: unknown; email?: unknown }
  try {
    body = await request.json()
  } catch {
    return respond(400, { error: 'The invitation request must contain valid JSON.' })
  }

  if (typeof body.workspaceId !== 'string' || typeof body.email !== 'string') {
    return respond(400, { error: 'Choose a workspace and enter an email address.' })
  }
  const email = body.email.trim().toLowerCase()
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return respond(400, { error: 'Enter a valid email address.' })
  }

  const { data: workspace, error: workspaceError } = await callerClient
    .from('workspaces')
    .select('id, type')
    .eq('id', body.workspaceId)
    .maybeSingle()
  if (workspaceError) {
    return respond(500, { error: `Could not verify the workspace: ${workspaceError.message}` })
  }
  if (!workspace) {
    return respond(404, { error: 'Workspace not found or you do not have access to it.' })
  }
  if (workspace.type !== 'work') {
    return respond(403, { error: 'Private workspaces cannot have invited members.' })
  }

  const { data: membership, error: membershipError } = await callerClient
    .from('workspace_members')
    .select('user_id')
    .eq('workspace_id', workspace.id)
    .eq('user_id', user.id)
    .maybeSingle()
  if (membershipError) {
    return respond(500, { error: `Could not verify workspace membership: ${membershipError.message}` })
  }
  if (!membership) {
    return respond(403, { error: 'Only current workspace members can invite people.' })
  }

  const { data: matchingUsers, error: lookupError } = await adminClient.rpc(
    'find_auth_user_by_email',
    { target_email: email },
  )
  if (lookupError) return respond(500, { error: `Could not look up the account: ${lookupError.message}` })
  const existingUser = matchingUsers?.[0] ?? null

  const { data: pendingInvite, error: pendingInviteError } = await adminClient
    .from('workspace_invitations')
    .select('id')
    .eq('workspace_id', workspace.id)
    .eq('email', email)
    .is('accepted_at', null)
    .maybeSingle()
  if (pendingInviteError) {
    return respond(500, { error: `Could not check existing invitations: ${pendingInviteError.message}` })
  }
  if (pendingInvite) return respond(200, { status: 'pending', email })

  if (existingUser) {
    if (existingUser.is_anonymous) {
      return respond(409, { error: 'Use the email address of a registered app account.' })
    }

    const existingUserId = existingUser.user_id

    if (!existingUser.email_confirmed_at) {
      const { error: saveInviteError } = await adminClient
        .from('workspace_invitations')
        .insert({ workspace_id: workspace.id, email, invited_by: user.id })
      if (saveInviteError) return respond(500, { error: `Could not save the invitation: ${saveInviteError.message}` })
      return respond(200, { status: 'pending_confirmation', email })
    }

    const { data: existingMembership, error: existingMembershipError } = await adminClient
      .from('workspace_members')
      .select('user_id')
      .eq('workspace_id', workspace.id)
      .eq('user_id', existingUserId)
      .maybeSingle()
    if (existingMembershipError) {
      return respond(500, { error: `Could not check workspace membership: ${existingMembershipError.message}` })
    }
    if (existingMembership) return respond(200, { status: 'already_member', email })

    const { error: addMemberError } = await adminClient
      .from('workspace_members')
      .insert({ workspace_id: workspace.id, user_id: existingUserId, role: 'member' })
    if (addMemberError) return respond(500, { error: `Could not add the account to this workspace: ${addMemberError.message}` })
    return respond(200, { status: 'added', email })
  }

  const appUrl = Deno.env.get('APP_URL')
  if (!appUrl) {
    return respond(500, { error: 'Set the APP_URL Edge Function secret to your deployed app URL before sending invitations.' })
  }

  const { data: invitation, error: invitationError } = await adminClient
    .from('workspace_invitations')
    .insert({
      workspace_id: workspace.id,
      email,
      invited_by: user.id,
    })
    .select('id')
    .single()
  if (invitationError) {
    return respond(500, { error: `Could not save the invitation: ${invitationError.message}` })
  }

  const { error: authInviteError } = await adminClient.auth.admin.inviteUserByEmail(
    email,
    { redirectTo: appUrl },
  )
  if (authInviteError) {
    const { error: cleanupError } = await adminClient
      .from('workspace_invitations')
      .delete()
      .eq('id', invitation.id)
    if (cleanupError) {
      return respond(500, {
        error: `Could not send the signup invitation and could not clear its pending record: ${cleanupError.message}`,
      })
    }
    return respond(502, { error: `Could not send the signup invitation: ${authInviteError.message}` })
  }

  return respond(200, { status: 'invited', email })
})
