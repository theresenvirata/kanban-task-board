-- Canonical Supabase schema, RLS policies, and server-side permissions.

create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  type text not null default 'personal' check (type in ('personal', 'work')),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint workspaces_owner_name_unique unique (owner_id, name)
);

create table if not exists public.workspace_members (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) > 0),
  status text not null default 'todo'
    check (status in ('todo', 'in_progress', 'in_review', 'done')),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  workspace_id uuid references public.workspaces (id) on delete cascade,
  created_at timestamptz not null default now(),
  description text,
  priority text not null default 'normal'
    check (priority in ('low', 'normal', 'high')),
  due_date date,
  assignee_id uuid references auth.users (id) on delete set null
);

alter table public.tasks
  add column if not exists workspace_id uuid references public.workspaces (id) on delete cascade;
alter table public.tasks
  add column if not exists assignee_id uuid references auth.users (id) on delete set null;

insert into public.workspaces (name, type, owner_id)
select 'Personal', 'personal', task_owners.user_id
from (select distinct user_id from public.tasks where user_id is not null) as task_owners
on conflict (owner_id, name) do nothing;

create or replace function public.add_workspace_owner_membership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.workspace_members (workspace_id, user_id, role)
  values (new.id, new.owner_id, 'owner')
  on conflict (workspace_id, user_id) do nothing;
  return new;
end;
$$;

revoke all on function public.add_workspace_owner_membership() from public, anon, authenticated;
drop trigger if exists add_workspace_owner_membership on public.workspaces;
create trigger add_workspace_owner_membership
  after insert on public.workspaces
  for each row execute function public.add_workspace_owner_membership();

insert into public.workspace_members (workspace_id, user_id, role)
select id, owner_id, 'owner'
from public.workspaces
on conflict (workspace_id, user_id) do nothing;

update public.tasks as task
set workspace_id = workspace.id
from public.workspaces as workspace
where task.workspace_id is null
  and workspace.owner_id = task.user_id
  and workspace.name = 'Personal';

alter table public.tasks
  alter column workspace_id set not null;

create index if not exists tasks_workspace_created_idx
  on public.tasks (workspace_id, created_at desc);
create unique index if not exists tasks_id_workspace_unique
  on public.tasks (id, workspace_id);

drop function if exists public.join_workspace_by_invite(text);
drop index if exists public.workspaces_invite_code_unique;
alter table public.workspaces drop column if exists invite_code;

delete from public.workspace_members as member
using public.workspaces as workspace
where member.workspace_id = workspace.id
  and workspace.type = 'personal'
  and member.user_id <> workspace.owner_id;

create or replace function public.prevent_non_owner_personal_membership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1
    from public.workspaces as workspace
    where workspace.id = new.workspace_id
      and workspace.type = 'personal'
      and workspace.owner_id <> new.user_id
  ) then
    raise exception 'Personal workspaces cannot have other members';
  end if;

  return new;
end;
$$;

drop trigger if exists workspace_members_personal_guard on public.workspace_members;
create trigger workspace_members_personal_guard
  before insert or update of workspace_id, user_id
  on public.workspace_members
  for each row execute function public.prevent_non_owner_personal_membership();

create or replace function public.prevent_personal_workspace_with_members()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.type = 'personal'
    and exists (
      select 1
      from public.workspace_members as member
      where member.workspace_id = new.id
        and member.user_id <> new.owner_id
    ) then
    raise exception 'Remove other members before making a workspace personal';
  end if;

  return new;
end;
$$;

drop trigger if exists workspace_type_personal_guard on public.workspaces;
create trigger workspace_type_personal_guard
  before update of type, owner_id
  on public.workspaces
  for each row execute function public.prevent_personal_workspace_with_members();

create table if not exists public.workspace_labels (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  color text not null default '#738f79'
    check (color ~ '^#[0-9A-Fa-f]{6}$'),
  created_at timestamptz not null default now(),
  constraint workspace_labels_id_workspace_unique unique (id, workspace_id)
);

create unique index if not exists workspace_labels_name_unique
  on public.workspace_labels (workspace_id, lower(name));

create table if not exists public.task_labels (
  task_id uuid not null,
  label_id uuid not null,
  workspace_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (task_id, label_id),
  foreign key (task_id, workspace_id)
    references public.tasks (id, workspace_id) on delete cascade,
  foreign key (label_id, workspace_id)
    references public.workspace_labels (id, workspace_id) on delete cascade
);

create table if not exists public.task_comments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null,
  workspace_id uuid not null,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  author_name text not null,
  body text not null check (length(trim(body)) > 0),
  created_at timestamptz not null default now(),
  foreign key (task_id, workspace_id)
    references public.tasks (id, workspace_id) on delete cascade
);

create index if not exists task_comments_task_created_idx
  on public.task_comments (task_id, created_at);

create table if not exists public.workspace_invitations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  email text not null check (length(trim(email)) > 3),
  invited_by uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  accepted_by uuid references auth.users (id) on delete set null,
  accepted_at timestamptz
);

create unique index if not exists workspace_invitations_email_unique
  on public.workspace_invitations (workspace_id, lower(email))
  where accepted_at is null;

create table if not exists public.task_workspace_assignees (
  task_id uuid not null,
  assignee_id uuid not null,
  workspace_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (task_id, assignee_id),
  foreign key (task_id, workspace_id)
    references public.tasks (id, workspace_id) on delete cascade,
  foreign key (workspace_id, assignee_id)
    references public.workspace_members (workspace_id, user_id) on delete cascade
);

insert into public.task_workspace_assignees (task_id, assignee_id, workspace_id)
select task.id, task.assignee_id, task.workspace_id
from public.tasks as task
join public.workspace_members as membership
  on membership.workspace_id = task.workspace_id
  and membership.user_id = task.assignee_id
where task.assignee_id is not null
  and task.assignee_id <> task.user_id
on conflict (task_id, assignee_id) do nothing;

update public.tasks
set assignee_id = null
where assignee_id is not null;

delete from public.task_workspace_assignees as assignee
using public.workspaces as workspace
where assignee.workspace_id = workspace.id
  and workspace.type = 'personal';

create or replace function public.prevent_assignees_in_private_workspaces()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1
    from public.workspaces as workspace
    where workspace.id = new.workspace_id
      and workspace.type = 'personal'
  ) then
    raise exception 'Private workspaces cannot have task assignees';
  end if;

  return new;
end;
$$;

revoke all on function public.prevent_assignees_in_private_workspaces()
  from public, anon, authenticated;

drop trigger if exists prevent_assignees_in_private_workspaces
  on public.task_workspace_assignees;
create trigger prevent_assignees_in_private_workspaces
  before insert or update on public.task_workspace_assignees
  for each row execute function public.prevent_assignees_in_private_workspaces();

create or replace function public.prevent_legacy_assignee_in_private_workspaces()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.assignee_id is not null
    and exists (
      select 1
      from public.workspaces as workspace
      where workspace.id = new.workspace_id
        and workspace.type = 'personal'
    ) then
    raise exception 'Private workspaces cannot have task assignees';
  end if;

  return new;
end;
$$;

revoke all on function public.prevent_legacy_assignee_in_private_workspaces()
  from public, anon, authenticated;

drop trigger if exists prevent_legacy_assignee_in_private_workspaces
  on public.tasks;
create trigger prevent_legacy_assignee_in_private_workspaces
  before insert or update of workspace_id, assignee_id on public.tasks
  for each row execute function public.prevent_legacy_assignee_in_private_workspaces();

create or replace function public.prevent_private_workspace_with_assignees()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.type = 'personal'
    and (
      exists (
        select 1
        from public.task_workspace_assignees as assignee
        where assignee.workspace_id = new.id
      )
      or exists (
        select 1
        from public.tasks as task
        where task.workspace_id = new.id
          and task.assignee_id is not null
      )
    ) then
    raise exception 'Remove task assignees before making a workspace private';
  end if;

  return new;
end;
$$;

revoke all on function public.prevent_private_workspace_with_assignees()
  from public, anon, authenticated;

drop trigger if exists prevent_private_workspace_with_assignees
  on public.workspaces;
create trigger prevent_private_workspace_with_assignees
  before update of type on public.workspaces
  for each row execute function public.prevent_private_workspace_with_assignees();

create or replace function public.find_auth_user_by_email(target_email text)
returns table (
  user_id uuid,
  email text,
  email_confirmed_at timestamptz,
  is_anonymous boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select account.id, account.email, account.email_confirmed_at, account.is_anonymous
  from auth.users as account
  where lower(account.email) = lower(target_email)
  limit 1;
$$;

create or replace function public.get_workspace_members(target_workspace_id uuid)
returns table (user_id uuid, name text)
language sql
stable
security definer
set search_path = ''
as $$
  select
    account.id,
    coalesce(
      nullif(trim(concat_ws(
        ' ',
        account.raw_user_meta_data ->> 'first_name',
        account.raw_user_meta_data ->> 'last_name'
      )), ''),
      nullif(split_part(coalesce(account.email, ''), '@', 1), ''),
      'Workspace member'
    )
  from public.workspace_members as membership
  join public.workspaces as workspace
    on workspace.id = membership.workspace_id
  join auth.users as account
    on account.id = membership.user_id
  where membership.workspace_id = target_workspace_id
    and exists (
      select 1
      from public.workspace_members as caller
      where caller.workspace_id = target_workspace_id
        and caller.user_id = (select auth.uid())
    )
    and (
      workspace.type = 'work'
      or workspace.owner_id = (select auth.uid())
    )
  order by 2, 1;
$$;

create or replace function public.accept_workspace_invitations()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  current_email text;
  is_guest boolean;
  pending_invitation record;
  accepted_count integer := 0;
begin
  if current_user_id is null then
    raise exception 'Sign in before accepting workspace invitations';
  end if;

  select account.email, account.is_anonymous
    into current_email, is_guest
  from auth.users as account
  where account.id = current_user_id;

  if is_guest or current_email is null then
    return 0;
  end if;

  for pending_invitation in
    select invitation.id, invitation.workspace_id
    from public.workspace_invitations as invitation
    join public.workspaces as workspace
      on workspace.id = invitation.workspace_id
    where lower(invitation.email) = lower(current_email)
      and invitation.accepted_at is null
      and workspace.type = 'work'
  loop
    insert into public.workspace_members (workspace_id, user_id, role)
    values (pending_invitation.workspace_id, current_user_id, 'member')
    on conflict (workspace_id, user_id) do nothing;

    update public.workspace_invitations
      set accepted_by = current_user_id,
          accepted_at = now()
      where id = pending_invitation.id;

    accepted_count := accepted_count + 1;
  end loop;

  return accepted_count;
end;
$$;

alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.tasks enable row level security;
alter table public.workspace_labels enable row level security;
alter table public.task_labels enable row level security;
alter table public.task_comments enable row level security;
alter table public.workspace_invitations enable row level security;
alter table public.task_workspace_assignees enable row level security;

drop policy if exists "Users can view their own workspaces" on public.workspaces;
drop policy if exists "Workspace members can view workspaces" on public.workspaces;
create policy "Workspace members can view workspaces"
  on public.workspaces for select
  to authenticated
  using (
    (select auth.uid()) = owner_id
    or exists (
      select 1
      from public.workspace_members as member
      where member.workspace_id = workspaces.id
        and member.user_id = (select auth.uid())
    )
  );

drop policy if exists "Users can create their own workspaces" on public.workspaces;
create policy "Users can create their own workspaces"
  on public.workspaces for insert
  to authenticated
  with check ((select auth.uid()) = owner_id);

drop policy if exists "Users can update their own workspaces" on public.workspaces;
drop policy if exists "Workspace owners can update workspaces" on public.workspaces;
create policy "Workspace owners can update workspaces"
  on public.workspaces for update
  to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

drop policy if exists "Users can delete their own workspaces" on public.workspaces;
drop policy if exists "Workspace owners can delete workspaces" on public.workspaces;
create policy "Workspace owners can delete workspaces"
  on public.workspaces for delete
  to authenticated
  using ((select auth.uid()) = owner_id);

drop policy if exists "Members can view their own memberships" on public.workspace_members;
create policy "Members can view their own memberships"
  on public.workspace_members for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can view their own tasks" on public.tasks;
drop policy if exists "Workspace members can view tasks" on public.tasks;
create policy "Workspace members can view tasks"
  on public.tasks for select
  to authenticated
  using (
    exists (
      select 1
      from public.workspace_members as member
      where member.workspace_id = tasks.workspace_id
        and member.user_id = (select auth.uid())
    )
  );

drop policy if exists "Users can create their own tasks" on public.tasks;
drop policy if exists "Workspace members can create tasks" on public.tasks;
create policy "Workspace members can create tasks"
  on public.tasks for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.workspace_members as member
      where member.workspace_id = tasks.workspace_id
        and member.user_id = (select auth.uid())
    )
  );

drop policy if exists "Users can update their own tasks" on public.tasks;
drop policy if exists "Workspace members can update tasks" on public.tasks;
create policy "Workspace members can update tasks"
  on public.tasks for update
  to authenticated
  using (
    exists (
      select 1
      from public.workspace_members as member
      where member.workspace_id = tasks.workspace_id
        and member.user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1
      from public.workspace_members as member
      where member.workspace_id = tasks.workspace_id
        and member.user_id = (select auth.uid())
    )
  );

drop policy if exists "Users can delete their own tasks" on public.tasks;
drop policy if exists "Workspace members can delete tasks" on public.tasks;
create policy "Workspace members can delete tasks"
  on public.tasks for delete
  to authenticated
  using (
    exists (
      select 1
      from public.workspace_members as member
      where member.workspace_id = tasks.workspace_id
        and member.user_id = (select auth.uid())
    )
  );

drop policy if exists "Workspace members can manage labels" on public.workspace_labels;
create policy "Workspace members can manage labels"
  on public.workspace_labels for all
  to authenticated
  using (
    exists (
      select 1
      from public.workspace_members as member
      where member.workspace_id = workspace_labels.workspace_id
        and member.user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1
      from public.workspace_members as member
      where member.workspace_id = workspace_labels.workspace_id
        and member.user_id = (select auth.uid())
    )
  );

drop policy if exists "Workspace members can view task labels" on public.task_labels;
create policy "Workspace members can view task labels"
  on public.task_labels for select
  to authenticated
  using (
    exists (
      select 1
      from public.workspace_members as member
      where member.workspace_id = task_labels.workspace_id
        and member.user_id = (select auth.uid())
    )
  );

drop policy if exists "Workspace members can label tasks" on public.task_labels;
create policy "Workspace members can label tasks"
  on public.task_labels for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.workspace_members as member
      where member.workspace_id = task_labels.workspace_id
        and member.user_id = (select auth.uid())
    )
  );

drop policy if exists "Workspace members can remove task labels" on public.task_labels;
create policy "Workspace members can remove task labels"
  on public.task_labels for delete
  to authenticated
  using (
    exists (
      select 1
      from public.workspace_members as member
      where member.workspace_id = task_labels.workspace_id
        and member.user_id = (select auth.uid())
    )
  );

drop policy if exists "Workspace members can view task comments" on public.task_comments;
create policy "Workspace members can view task comments"
  on public.task_comments for select
  to authenticated
  using (
    exists (
      select 1
      from public.workspace_members as member
      where member.workspace_id = task_comments.workspace_id
        and member.user_id = (select auth.uid())
    )
  );

drop policy if exists "Workspace members can create task comments" on public.task_comments;
create policy "Workspace members can create task comments"
  on public.task_comments for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1
      from public.workspace_members as member
      where member.workspace_id = task_comments.workspace_id
        and member.user_id = (select auth.uid())
    )
  );

drop policy if exists "Workspace members can view task workspace assignees"
  on public.task_workspace_assignees;
create policy "Workspace members can view task workspace assignees"
  on public.task_workspace_assignees for select
  to authenticated
  using (
    exists (
      select 1
      from public.workspace_members as member
      where member.workspace_id = task_workspace_assignees.workspace_id
        and member.user_id = (select auth.uid())
    )
  );

drop policy if exists "Workspace members can assign workspace members"
  on public.task_workspace_assignees;
create policy "Workspace members can assign workspace members"
  on public.task_workspace_assignees for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.workspace_members as member
      where member.workspace_id = task_workspace_assignees.workspace_id
        and member.user_id = (select auth.uid())
    )
  );

drop policy if exists "Workspace members can unassign workspace members"
  on public.task_workspace_assignees;
create policy "Workspace members can unassign workspace members"
  on public.task_workspace_assignees for delete
  to authenticated
  using (
    exists (
      select 1
      from public.workspace_members as member
      where member.workspace_id = task_workspace_assignees.workspace_id
        and member.user_id = (select auth.uid())
    )
  );

revoke all on public.workspaces, public.workspace_members, public.tasks,
  public.workspace_labels, public.task_labels, public.task_comments,
  public.workspace_invitations, public.task_workspace_assignees
  from public, anon, authenticated;

grant select, insert, update, delete on public.workspaces to authenticated;
grant select on public.workspace_members to authenticated;
grant select, delete on public.tasks to authenticated;
grant insert (title, status, user_id, workspace_id, description, priority, due_date)
  on public.tasks to authenticated;
grant update (title, status, workspace_id, description, priority, due_date)
  on public.tasks to authenticated;
grant select, insert, delete on public.workspace_labels to authenticated;
grant update (name, color) on public.workspace_labels to authenticated;
grant select, insert, delete on public.task_labels to authenticated;
grant select, insert on public.task_comments to authenticated;
grant select, insert, delete on public.task_workspace_assignees to authenticated;

revoke all on function public.find_auth_user_by_email(text) from public, anon, authenticated;
revoke all on function public.get_workspace_members(uuid) from public, anon;
grant execute on function public.get_workspace_members(uuid) to authenticated;
revoke all on function public.accept_workspace_invitations() from public, anon;
grant execute on function public.accept_workspace_invitations() to authenticated;

revoke all on public.workspace_invitations from public, anon, authenticated;

-- Keep legacy placeholder-member tables inaccessible without deleting their data.
do $$
begin
  if to_regclass('public.team_members') is not null then
    execute 'revoke all on public.team_members from public, anon, authenticated';
  end if;
  if to_regclass('public.task_assignees') is not null then
    execute 'revoke all on public.task_assignees from public, anon, authenticated';
  end if;
end;
$$;

do $$
declare
  target_table text;
  publication_includes_all boolean;
begin
  select puballtables
    into publication_includes_all
  from pg_publication
  where pubname = 'supabase_realtime';

  if not found then
    raise exception 'The supabase_realtime publication is required for live updates';
  end if;

  if not publication_includes_all then
    foreach target_table in array array[
      'workspaces',
      'workspace_members',
      'tasks',
      'workspace_labels',
      'task_labels',
      'task_comments',
      'task_workspace_assignees'
    ] loop
      if not exists (
        select 1
        from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = target_table
      ) then
        execute format('alter publication supabase_realtime add table public.%I', target_table);
      end if;
    end loop;
  end if;
end;
$$;

grant select, insert, delete
  on table public.workspace_invitations
  to service_role;

grant select, insert
  on table public.workspace_members
  to service_role;

grant execute
  on function public.find_auth_user_by_email(text)
  to service_role;

