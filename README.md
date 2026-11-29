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
- **Personal and work workspaces:** Each workspace has its own board and My
  Tasks view. A personal workspace is private to its owner. Workspaces can be
  shared with invited members. “Personal workspace” describes a workspace
  type; it is separate from whether you use a guest or email account.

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

## Collaboration and task details

- Invite real application members to work workspaces by email. Existing
  accounts can be added, while new users receive an invitation and join after
  accepting it.
- Assign one or more current workspace members to a task. The task creator is
  always included, and other members can be searched by name.
- Create custom colored labels, apply multiple labels to tasks, and filter the
  board by label.
- Open task details to read and add comments. Comments appear chronologically
  with timestamps.
- Personal workspaces cannot have other members.

The app communicates directly with Supabase from the frontend and provides
loading, empty, and error states to make sync and setup issues visible. Email
invitations also require the Supabase invitation function and Auth email
delivery to be configured.

Copyright © 2026 Therese Virata.