# Kanban Task Board

This kanban task baord is a responsive workspace app for organizing tasks, tracking
progress, and collaborating with teammates.

## Accounts and workspaces

- **Guest account:** A guest session starts automatically on first launch and
  is labeled Guest User. The anonymous sign-in session is kept in the browser;
  guest tasks and workspaces are stored in the connected Supabase project.
  Keep using the same browser profile to return to that guest account.
- **Email authentication limitation:** Email/password authentication is not
  currently available in the deployed demo because of the Supabase project's
  email/auth limits. Use the automatically created guest account to try the
  app. The account UI in the code requires a working Supabase Auth email
  configuration before email sign-up, confirmation, or sign-in can be relied on.
- **Guest data:** Guest accounts are separate Supabase identities. Signing out
  starts a new guest session; it does not restore the previous guest identity
  if its browser data has been cleared. Guest data is not transferred to an
  email account if email authentication is enabled later.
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

- Invite registered application members to public workspaces by email.
  Existing accounts can be added directly. Inviting someone who does not yet
  have an account requires Supabase Auth email delivery, which may be
  restricted by the current project's email limits.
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
the browser. The selected workspace and Board/My Tasks view are restored after
a refresh, and connected sessions receive live task, tag, assignment, comment,
and workspace updates through Supabase Realtime. On small screens, the board
columns can be scrolled horizontally.

Tags can be created, renamed, recolored, and removed from **Manage tags**.
The tag manager shows how many tasks use each tag; deleting a tag also removes
it from those tasks after confirmation.

Copyright © 2026 Therese Virata.