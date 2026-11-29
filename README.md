# Kanban Task Board

A responsive Kanban board with workspace-scoped task data backed by Supabase.
On first launch, the app automatically creates a Supabase anonymous guest
session with the first name `Guest` and last name `User`. Create an email
account or sign in from the account menu when desired; guest sessions and email
accounts use separate Supabase identities.

Create separate personal and work workspaces, each with its own board and My
Tasks view. Boards are visible only to workspace members. Share a workspace
invite code to let another guest or account join; Board shows every workspace
task, while My Tasks shows tasks assigned to you or unassigned tasks you
created.

## Set up Supabase

1. Create a Supabase project.
2. In **Authentication → Providers → Anonymous Sign-Ins**, enable anonymous
   sign-ins. Keep email/password enabled if you want to create or sign in to a
   permanent account from the app.
3. Open the SQL Editor and run the contents of [`supabase/schema.sql`](./supabase/schema.sql).
   This is the SQL setup file: it creates workspaces, membership, invite-code
   joining, and task tables; applies row-level security; and moves existing
   tasks into their owners’ Personal workspaces. If you already ran an earlier
   setup, run this updated script again.
4. Copy `.env.example` to `.env.local` and set your project URL and publishable
   (or legacy anon) key:

   ```env
   VITE_SUPABASE_URL=https://your-project.supabase.co
   VITE_SUPABASE_ANON_KEY=your-publishable-or-anon-key
   ```

   The frontend key is intended to be public; never put a `service_role` key in
   a `VITE_` variable or commit real credentials.
5. Install dependencies and start the app:

   ```sh
   npm install
   npm run dev
   ```

Tasks are queried and written directly from the browser. RLS restricts access
to tasks in workspaces the current user belongs to; the frontend filter is not
a security boundary. Each task records the authenticated Supabase user's UUID
in `user_id`, including when the user is an anonymous guest. Guest tasks and
workspaces are stored in the connected Supabase project, while the anonymous
sign-in session is kept in the browser.
Use the same browser profile to continue a guest session. Clearing browser data
or signing out can make that guest identity inaccessible. Creating an email
account or signing in switches to a separate user identity; guest tasks are not
copied into the email account, and signing out starts a new guest session.

Only signed-in email accounts can choose first and last names; those values are
saved as Supabase Auth user metadata and edited from the account menu. Guest
accounts always display as Guest User. No additional database table or schema
change is needed.

Workspaces that were previously upgraded from guest to email retain the same
Supabase user ID. Those existing tasks cannot be automatically distinguished
from later account tasks; use a different account if you need a fully separate
identity.

The JavaScript client in `src/lib/supabase.js` is app code and must not be
pasted into the SQL Editor.

## Development

```sh
npm run lint
npm run build
```