grant select, insert, delete
  on table public.workspace_invitations
  to service_role;

grant select, insert
  on table public.workspace_members
  to service_role;

grant execute
  on function public.find_auth_user_by_email(text)
  to service_role;
