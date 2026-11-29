# Kanban Task Board

Kanban Task Board is a responsive workspace app for organizing tasks, tracking
progress, and collaborating with teammates.

## Accounts and workspaces

- **Guest account:** A guest session starts automatically on first launch and
  is labeled Guest User. The anonymous sign-in session is kept in the browser;
  guest tasks and workspaces are stored in the connected Supabase project.
  Keep using the same browser profile to return to that guest account.
- **Email account:** Sign up or sign in with an email and password to use a
  registered account. Signed-in users can add a first and last name from the
  account menu.
- **Separate identities:** A guest account and an email account are different
  Supabase users. Signing in to an email account does not transfer guest tasks
  or workspaces. Signing out starts a new guest session; it does not restore a
  previous guest session if its browser data has been cleared.
- **Personal and shareable workspaces:** Every account gets a private Personal
  workspace. Additional workspaces can be private or public (invite-only);
  public workspaces are not visible to everyone. Each workspace has its own
  board and My Tasks view. Workspace type is separate from whether you use a
  guest or email account.

Tasks and workspaces are stored in the connected Supabase project. Each task is
associated with its creating user and workspace, and Supabase Row Level
Security (RLS) restricts access to authorized workspace members.

## Boards and tasks

- View the workspace board in four workflow columns: **To Do**, **In Progress**,
  **In Review**, and **Done**.
- Create tasks with a title and optional description, low/normal/high priority,
  and due date.
- Drag tasks between columns to update their status.
- Search tasks and switch to **My Tasks** to focus on tasks assigned to you;
  **Board** shows the tasks in the active workspace.
- See due-date urgency on task cards, including due soon, due today, and
  overdue indicators.
- The selected workspace and Board/My Tasks view are restored after a refresh.
- Task, tag, assignment, comment, and membership changes sync live across
  connected sessions without reloading.

## Collaboration and task details

- Invite real application members to public workspaces by email. Existing
  accounts can be added, while new users receive an invitation and join after
  accepting it.
- Assign one or more current workspace members to tasks in public workspaces.
  The task creator is always included, and other members can be searched by
  name. Private workspaces do not support task assignees.
- Create tags using a ten-color palette, apply multiple tags to tasks, and
  filter the board by tag.
- Open task details to read and add comments. Comments appear chronologically
  with timestamps.
- Private workspaces cannot have other members or task assignees.

The app communicates directly with Supabase from the frontend and provides
loading, empty, and error states to make sync and setup issues visible. Email
invitations use a Supabase Edge Function so the service-role key never reaches
the browser. From the project root, link the Supabase CLI to your project and
deploy the function:

```sh
supabase functions deploy invite-workspace-member
```

Configure Supabase Auth email delivery and allow the deployed website URL in
**Authentication → URL Configuration → Redirect URLs**. New-account
confirmation redirects to the current app origin; invitation redirects use the
`APP_URL` Edge Function secret, which should be set to the deployed website:

```sh
npx supabase secrets set APP_URL=https://your-deployed-site.example
```

Keep `SUPABASE_SERVICE_ROLE_KEY` only in the Edge Function environment; never
put it in a frontend `VITE_` variable. If the app reports that it could not
reach the invitation service, check that the function is deployed to the same
Supabase project configured in `.env.local`, then inspect its logs and the
browser network error. The canonical database setup is
[`supabase/schema.sql`](./supabase/schema.sql). It includes the invitation
service-role permissions, private-workspace assignment guards, and Supabase
Realtime publication setup. Apply this schema in the Supabase SQL Editor when
setting up the project or enabling live updates on an existing database.

Tags can be created, renamed, recolored, and removed from **Manage tags**.
The tag manager shows how many tasks use each tag; deleting a tag also removes
it from those tasks after confirmation.

Copyright © 2026 Therese Virata.