import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { FunctionsHttpError } from '@supabase/supabase-js'
import { createGuestSession, getOrCreateGuestSession, isSupabaseConfigured, supabase } from './lib/supabase.js'
import './App.css'

const columns = [
  { id: 'todo', label: 'To Do', color: 'blue' },
  { id: 'in_progress', label: 'In Progress', color: 'violet' },
  { id: 'in_review', label: 'In Review', color: 'amber' },
  { id: 'done', label: 'Done', color: 'green' },
]

const priorities = ['low', 'normal', 'high']
const tagColors = [
  { name: 'Sage', color: '#738f79' },
  { name: 'Blue', color: '#567c9f' },
  { name: 'Violet', color: '#8064a2' },
  { name: 'Amber', color: '#b57d32' },
  { name: 'Rose', color: '#b65d70' },
  { name: 'Teal', color: '#3f8c87' },
  { name: 'Coral', color: '#c86f5c' },
  { name: 'Slate', color: '#657483' },
  { name: 'Plum', color: '#965b83' },
  { name: 'Navy', color: '#405e85' },
]
const defaultTagColor = tagColors[0].color

async function getInviteErrorMessage(error) {
  if (!(error instanceof FunctionsHttpError)) return error.message

  const response = error.context.clone()
  try {
    const body = await response.json()
    if (typeof body?.error === 'string') return body.error
    return `The invitation service returned HTTP ${response.status} without an error message.`
  } catch (parseError) {
    return `The invitation service returned HTTP ${response.status}, but its error response could not be read: ${parseError.message}`
  }
}

const emptyTask = {
  title: '',
  description: '',
  status: 'todo',
  priority: 'normal',
  due_date: '',
  assigneeIds: [],
  labelIds: [],
}

const iconPaths = {
  board: <><rect x="3" y="3" width="7" height="8" rx="1.5" /><rect x="14" y="3" width="7" height="5" rx="1.5" /><rect x="14" y="12" width="7" height="9" rx="1.5" /><rect x="3" y="15" width="7" height="6" rx="1.5" /></>,
  home: <><path d="m3 10 9-7 9 7" /><path d="M5 9v11h14V9M9 20v-6h6v6" /></>,
  work: <><rect x="3" y="7" width="18" height="14" rx="2" /><path d="M8 7V4h8v3M3 12h18m-11 0v2h4v-2" /></>,
  plus: <><path d="M12 5v14M5 12h14" /></>,
  search: <><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 4 4" /></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 11h18" /></>,
  chevron: <path d="m8 10 4 4 4-4" />,
  dots: <><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></>,
  close: <><path d="m18 6-12 12M6 6l12 12" /></>,
  trash: <><path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m4 4v6m6-6v6" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M5 21a7 7 0 0 1 14 0" /></>,
  lock: <><rect x="4" y="10" width="16" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></>,
  cloud: <path d="M7 18a5 5 0 0 1-.7-9.95A6 6 0 0 1 18 9a4.5 4.5 0 0 1-.5 9H7Z" />,
  alert: <><path d="m10.3 3.9-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3l-8-14a2 2 0 0 0-3.4-.1Z" /><path d="M12 9v4m0 4h.01" /></>,
  check: <path d="m5 12 4 4L19 6" />,
  copy: <><rect x="8" y="8" width="13" height="13" rx="2" /><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" /></>,
  arrow: <><path d="M7 17 17 7M7 7h10v10" /></>,
}

function Icon({ name, size = 18, ...props }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      {iconPaths[name]}
    </svg>
  )
}

function formatDueDate(value) {
  if (!value) return null
  const date = new Date(`${value}T12:00:00`)
  return new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' }).format(date)
}

function getDueDateUrgency(value, status) {
  if (!value || status === 'done') return null
  const [year, month, day] = value.split('-').map(Number)
  const dueDate = new Date(year, month - 1, day)
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const daysUntilDue = Math.round((dueDate - today) / 86400000)
  if (daysUntilDue < 0) return { className: 'overdue', label: 'Overdue' }
  if (daysUntilDue === 0) return { className: 'due-today', label: 'Due today' }
  if (daysUntilDue <= 2) {
    return { className: 'due-soon', label: daysUntilDue === 1 ? 'Due tomorrow' : 'Due in 2 days' }
  }
  return { className: '', label: formatDueDate(value) }
}

async function fetchTasks(workspaceId) {
  const { data: taskRows, error: taskError } = await supabase
    .from('tasks')
    .select('id, title, description, status, priority, due_date, created_at, user_id')
    .eq('workspace_id', workspaceId)
    .order('created_at', { ascending: false })
  if (taskError) return { data: null, error: taskError }
  if (!taskRows?.length) return { data: [], error: null }

  const taskIds = taskRows.map((task) => task.id)
  const [assigneeResult, labelResult] = await Promise.all([
    supabase
      .from('task_workspace_assignees')
      .select('task_id, assignee_id')
      .in('task_id', taskIds),
    supabase
      .from('task_labels')
      .select('task_id, label:workspace_labels(id, name, color)')
      .in('task_id', taskIds),
  ])
  if (assigneeResult.error) return { data: null, error: assigneeResult.error }
  if (labelResult.error) return { data: null, error: labelResult.error }

  const assigneesByTask = new Map()
  for (const row of assigneeResult.data ?? []) {
    if (!assigneesByTask.has(row.task_id)) assigneesByTask.set(row.task_id, [])
    assigneesByTask.get(row.task_id).push(row.assignee_id)
  }
  const labelsByTask = new Map()
  for (const row of labelResult.data ?? []) {
    if (!labelsByTask.has(row.task_id)) labelsByTask.set(row.task_id, [])
    if (row.label) labelsByTask.get(row.task_id).push(row.label)
  }

  return {
    data: taskRows.map((task) => ({
      ...task,
      assigneeIds: assigneesByTask.get(task.id) ?? [],
      labels: labelsByTask.get(task.id) ?? [],
    })),
    error: null,
  }
}

function attachWorkspaceMembers(tasks, workspaceMembers, workspaceType) {
  const memberById = new Map(workspaceMembers.map((member) => [member.user_id, member]))
  return tasks.map((task) => {
    const assigneeIds = workspaceType === 'personal'
      ? []
      : new Set([task.user_id, ...(task.assigneeIds ?? [])])
    return {
      ...task,
      assignees: [...assigneeIds].map((id) => memberById.get(id)).filter(Boolean),
    }
  })
}

async function syncTaskLinks(taskId, workspaceId, assigneeIds, labelIds) {
  const links = [
    { table: 'task_workspace_assignees', foreignKey: 'assignee_id', values: assigneeIds },
    { table: 'task_labels', foreignKey: 'label_id', values: labelIds },
  ]

  for (const link of links) {
    const { error: deleteError } = await supabase
      .from(link.table)
      .delete()
      .eq('task_id', taskId)
    if (deleteError) return deleteError

    if (link.values.length) {
      const { error: insertError } = await supabase
        .from(link.table)
        .insert(link.values.map((id) => ({
          task_id: taskId,
          [link.foreignKey]: id,
          workspace_id: workspaceId,
        })))
      if (insertError) return insertError
    }
  }

  return null
}

async function fetchWorkspaces(userId) {
  const { error: defaultWorkspaceError } = await supabase
    .from('workspaces')
    .upsert(
      { owner_id: userId, name: 'Personal', type: 'personal' },
      { onConflict: 'owner_id,name', ignoreDuplicates: true },
    )
  if (defaultWorkspaceError) return { data: null, error: defaultWorkspaceError }

  return supabase
    .from('workspaces')
    .select('id, name, type, owner_id, created_at')
    .order('created_at', { ascending: true })
}

function getNavigationFromLocation() {
  const searchParams = new URLSearchParams(window.location.search)
  return {
    workspaceId: searchParams.get('workspace'),
    view: searchParams.get('view') === 'my_tasks' ? 'my_tasks' : 'board',
  }
}

function App() {
  const [initialNavigation] = useState(getNavigationFromLocation)
  const [user, setUser] = useState(null)
  const [tasks, setTasks] = useState([])
  const [workspaceMembers, setWorkspaceMembers] = useState([])
  const [workspaceLabels, setWorkspaceLabels] = useState([])
  const [labelFilter, setLabelFilter] = useState('')
  const [workspaces, setWorkspaces] = useState([])
  const [activeWorkspaceId, setActiveWorkspaceId] = useState(null)
  const [activeView, setActiveView] = useState(initialNavigation.view)
  const [loading, setLoading] = useState(isSupabaseConfigured)
  const [authLoading, setAuthLoading] = useState(isSupabaseConfigured)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [modalOpen, setModalOpen] = useState(false)
  const [workspaceModalOpen, setWorkspaceModalOpen] = useState(false)
  const [workspaceMenuOpen, setWorkspaceMenuOpen] = useState(false)
  const [workspaceDraft, setWorkspaceDraft] = useState({ name: '', type: 'personal' })
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteMessage, setInviteMessage] = useState('')
  const [accountOpen, setAccountOpen] = useState(false)
  const [accountMessage, setAccountMessage] = useState('')
  const [teamModalOpen, setTeamModalOpen] = useState(false)
  const [labelsModalOpen, setLabelsModalOpen] = useState(false)
  const [memberSearch, setMemberSearch] = useState('')
  const [labelDraft, setLabelDraft] = useState({ id: null, name: '', color: defaultTagColor })
  const [comments, setComments] = useState([])
  const [commentsLoading, setCommentsLoading] = useState(false)
  const [commentDraft, setCommentDraft] = useState('')
  const [editingTask, setEditingTask] = useState(null)
  const [taskDraft, setTaskDraft] = useState(emptyTask)
  const [saving, setSaving] = useState(false)
  const [draggedTaskId, setDraggedTaskId] = useState(null)
  const lastAuthUserId = useRef(null)
  const activeWorkspaceIdRef = useRef(null)
  const workspaceLoadRequestId = useRef(0)
  const commentsRequestId = useRef(0)
  const userId = user?.id
  const activeWorkspace = workspaces.find((workspace) => workspace.id === activeWorkspaceId) ?? null
  const profileName = user?.is_anonymous
    ? 'Guest User'
    : [user?.user_metadata?.first_name, user?.user_metadata?.last_name].filter(Boolean).join(' ')
  const avatarInitial = profileName[0] ?? user?.email?.[0] ?? 'G'
  const accountLabel = profileName || user?.email || 'Guest session'

  useEffect(() => {
    if (!activeWorkspaceId) return
    const url = new URL(window.location.href)
    url.searchParams.set('workspace', activeWorkspaceId)
    if (activeView === 'my_tasks') url.searchParams.set('view', 'my_tasks')
    else url.searchParams.delete('view')
    window.history.replaceState(window.history.state, '', url)
  }, [activeWorkspaceId, activeView])

  const loadTasks = useCallback(async () => {
    if (!supabase || !userId || !activeWorkspaceId) return
    const workspaceId = activeWorkspaceId
    const { data, error: taskError } = await fetchTasks(workspaceId)
    if (lastAuthUserId.current !== userId || activeWorkspaceIdRef.current !== workspaceId) return

    if (taskError) {
      setError(taskError.message)
    } else {
      setTasks(attachWorkspaceMembers(data ?? [], workspaceMembers, activeWorkspace?.type))
      setError('')
    }
    setLoading(false)
  }, [userId, activeWorkspaceId, workspaceMembers, activeWorkspace?.type])

  const loadWorkspaceData = useCallback(async (workspaceId = activeWorkspaceId) => {
    if (!supabase || !userId || !workspaceId) return
    const workspace = workspaces.find((item) => item.id === workspaceId)
    if (!workspace) return

    const requestId = ++workspaceLoadRequestId.current
    const [taskResult, memberResult, labelResult] = await Promise.all([
      fetchTasks(workspaceId),
      supabase.rpc('get_workspace_members', { target_workspace_id: workspaceId }),
      supabase
        .from('workspace_labels')
        .select('id, name, color, created_at')
        .eq('workspace_id', workspaceId)
        .order('name', { ascending: true }),
    ])
    if (
      requestId !== workspaceLoadRequestId.current
      || lastAuthUserId.current !== userId
      || activeWorkspaceIdRef.current !== workspaceId
    ) return

    const members = memberResult.data ?? []
    setWorkspaceMembers(members)
    setTasks(attachWorkspaceMembers(taskResult.data ?? [], members, workspace.type))
    setWorkspaceLabels(labelResult.data ?? [])
    const loadError = taskResult.error
      ? `Could not load tasks: ${taskResult.error.message}`
      : memberResult.error
        ? `Could not load workspace members: ${memberResult.error.message}`
        : labelResult.error
          ? `Could not load labels: ${labelResult.error.message}`
          : ''
    setError(loadError)
    setLoading(false)
  }, [userId, activeWorkspaceId, workspaces])

  useEffect(() => {
    if (!supabase) return undefined

    let active = true
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return
      const nextUser = session?.user ?? null
      if (lastAuthUserId.current !== nextUser?.id) {
        lastAuthUserId.current = nextUser?.id ?? null
        activeWorkspaceIdRef.current = null
        setTasks([])
        setWorkspaceMembers([])
        setWorkspaceLabels([])
        setLabelFilter('')
        setComments([])
        setCommentsLoading(false)
        commentsRequestId.current += 1
        setWorkspaces([])
        setActiveWorkspaceId(null)
        setQuery('')
        setLoading(Boolean(nextUser))
      }
      setUser(nextUser)
    })

    getOrCreateGuestSession()
      .then((sessionUser) => {
        if (active) setUser(sessionUser)
      })
      .catch((sessionError) => {
        if (active) {
          setError(`Could not start a guest session: ${sessionError.message}`)
          setLoading(false)
        }
      })
      .finally(() => {
        if (active) setAuthLoading(false)
      })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    if (!userId) return undefined

    let active = true
    const isAnonymous = user?.is_anonymous
    const loadUserWorkspaces = async () => {
      let invitationError = ''
      if (!isAnonymous) {
        const { error: acceptError } = await supabase.rpc('accept_workspace_invitations')
        if (acceptError) invitationError = `Could not accept workspace invitations: ${acceptError.message}`
      }
      const { data, error: workspaceError } = await fetchWorkspaces(userId)
      if (!active) return
      if (workspaceError) {
        const missingTable = workspaceError.message.includes("public.workspaces")
          && workspaceError.message.includes('schema cache')
        setError(missingTable
          ? 'The workspace tables are missing. Run supabase/schema.sql in Supabase, then reload the app.'
          : `Could not load workspaces: ${workspaceError.message}`)
        setLoading(false)
      } else {
        const availableWorkspaces = data ?? []
        setWorkspaces(availableWorkspaces)
        const currentId = activeWorkspaceIdRef.current
        const preferredWorkspaceId = currentId ?? initialNavigation.workspaceId
        const nextWorkspaceId = availableWorkspaces.some((workspace) => workspace.id === preferredWorkspaceId)
          ? preferredWorkspaceId
          : availableWorkspaces.find((workspace) =>
            workspace.owner_id === userId && workspace.name === 'Personal',
          )?.id ?? availableWorkspaces[0]?.id ?? null
        activeWorkspaceIdRef.current = nextWorkspaceId
        setActiveWorkspaceId(nextWorkspaceId)
        setError(invitationError)
      }
    }

    loadUserWorkspaces()
    return () => {
      active = false
    }
  }, [userId, user?.is_anonymous, initialNavigation.workspaceId])

  useEffect(() => {
    if (!userId || !activeWorkspaceId || !activeWorkspace) return undefined

    void loadWorkspaceData(activeWorkspaceId)
  }, [userId, activeWorkspaceId, activeWorkspace, loadWorkspaceData])

  const workspaceTasks = tasks

  const myTasks = useMemo(
    () => workspaceTasks.filter((task) => activeWorkspace?.type === 'personal'
      ? task.user_id === user?.id
      : task.assignees?.some((member) => member.user_id === user?.id)),
    [activeWorkspace?.type, user, workspaceTasks],
  )

  const viewTasks = useMemo(
    () => activeView === 'my_tasks' ? myTasks : workspaceTasks,
    [activeView, myTasks, workspaceTasks],
  )

  const filteredTasks = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase()
    return viewTasks.filter((task) =>
      (!normalizedQuery
        || `${task.title} ${task.description ?? ''}`.toLowerCase().includes(normalizedQuery))
      && (!labelFilter || task.labels?.some((label) => label.id === labelFilter)),
    )
  }, [query, labelFilter, viewTasks])

  const taskCreatorId = editingTask?.user_id ?? userId
  const taskMemberChoices = useMemo(() => {
    if (!userId || workspaceMembers.some((member) => member.user_id === userId)) return workspaceMembers
    return [{ user_id: userId, name: profileName || 'You' }, ...workspaceMembers]
  }, [workspaceMembers, userId, profileName])
  const matchingTaskMembers = taskMemberChoices.filter((member) =>
    member.user_id === taskCreatorId
    || member.name.toLowerCase().includes(memberSearch.trim().toLowerCase()),
  )

  const openNewTask = (status = 'todo') => {
    commentsRequestId.current += 1
    setEditingTask(null)
    setTaskDraft({
      ...emptyTask,
      status,
      assigneeIds: activeWorkspace?.type === 'work' && userId ? [userId] : [],
    })
    setMemberSearch('')
    setComments([])
    setCommentsLoading(false)
    setCommentDraft('')
    setModalOpen(true)
  }

  const selectWorkspace = (workspaceId) => {
    commentsRequestId.current += 1
    activeWorkspaceIdRef.current = workspaceId
    setActiveWorkspaceId(workspaceId)
    setActiveView('board')
    setQuery('')
    setLabelFilter('')
    setTasks([])
    setWorkspaceMembers([])
    setWorkspaceLabels([])
    setComments([])
    setCommentsLoading(false)
    setLoading(true)
    setWorkspaceMenuOpen(false)
  }

  const openWorkspaceModal = () => {
    setWorkspaceMenuOpen(false)
    setWorkspaceDraft({ name: '', type: 'personal' })
    setError('')
    setWorkspaceModalOpen(true)
  }

  const openTeamManager = () => {
    setInviteEmail('')
    setInviteMessage('')
    setError('')
    setTeamModalOpen(true)
  }

  const openLabelsManager = () => {
    setLabelDraft({ id: null, name: '', color: defaultTagColor })
    setError('')
    setLabelsModalOpen(true)
  }

  const createWorkspace = async (event) => {
    event.preventDefault()
    if (!supabase || !user) return
    const name = workspaceDraft.name.trim()
    if (!name) return

    setSaving(true)
    setError('')
    const { data, error: createError } = await supabase
      .from('workspaces')
      .insert({ name, type: workspaceDraft.type, owner_id: user.id })
      .select('id, name, type, owner_id, created_at')
      .single()

    if (createError) {
      setError(`Could not create workspace: ${createError.message}`)
      setSaving(false)
      return
    }

    setWorkspaces((current) => [...current, data])
    setWorkspaceModalOpen(false)
    setWorkspaceMenuOpen(false)
    setWorkspaceDraft({ name: '', type: 'personal' })
    setActiveWorkspaceId(data.id)
    activeWorkspaceIdRef.current = data.id
    setActiveView('board')
    setQuery('')
    setTasks([])
    setLoading(true)
    setSaving(false)
  }

  const inviteWorkspaceMember = async (event) => {
    event.preventDefault()
    const email = inviteEmail.trim()
    if (!supabase || !activeWorkspaceId || !email || activeWorkspace?.type !== 'work') return
    setSaving(true)
    setError('')
    setInviteMessage('')
    const { data, error: inviteError } = await supabase.functions.invoke(
      'invite-workspace-member',
      { body: { workspaceId: activeWorkspaceId, email } },
    )

    if (inviteError) {
      const message = inviteError.name === 'FunctionsFetchError'
        ? 'Could not reach the invitation service. Confirm that invite-workspace-member is deployed to this Supabase project, and check the browser network and Edge Function logs.'
        : await getInviteErrorMessage(inviteError)
      setError(`Could not invite ${email}: ${message}`)
    } else {
      const messages = {
        added: `Added ${email} to this workspace.`,
        already_member: `${email} is already a member of this workspace.`,
        invited: `A sign-up invitation was sent to ${email}. They will appear after accepting it.`,
        pending_confirmation: `${email} must confirm their account and sign in before joining this workspace.`,
        pending: `An invitation is already pending for ${email}.`,
      }
      setInviteMessage(messages[data?.status] ?? `Invitation sent to ${email}.`)
      setInviteEmail('')
      if (data?.status === 'added') {
        const { data: members, error: membersError } = await supabase.rpc(
          'get_workspace_members',
          { target_workspace_id: activeWorkspaceId },
        )
        if (membersError) setError(`Member added, but the list could not be refreshed: ${membersError.message}`)
        else setWorkspaceMembers(members ?? [])
      }
    }
    setSaving(false)
  }

  const saveWorkspaceLabel = async (event) => {
    event.preventDefault()
    if (!supabase || !user || !activeWorkspaceId || !labelDraft.name.trim()) return
    setSaving(true)
    setError('')
    const labelData = { name: labelDraft.name.trim(), color: labelDraft.color }
    let labelQuery = supabase.from('workspace_labels')
    if (labelDraft.id) {
      labelQuery = labelQuery
        .update(labelData)
        .eq('id', labelDraft.id)
        .eq('workspace_id', activeWorkspaceId)
    } else {
      labelQuery = labelQuery.insert({ ...labelData, workspace_id: activeWorkspaceId })
    }

    const { data, error: saveError } = await labelQuery
      .select('id, name, color, created_at')
      .single()

    if (saveError) {
      setError(`Could not ${labelDraft.id ? 'update' : 'create'} tag: ${saveError.message}`)
    } else {
      setWorkspaceLabels((current) => {
        const nextLabels = labelDraft.id
          ? current.map((label) => label.id === data.id ? data : label)
          : [...current, data]
        return nextLabels.sort((a, b) => a.name.localeCompare(b.name))
      })
      setTasks((current) => current.map((task) => ({
        ...task,
        labels: (task.labels ?? []).map((label) => label.id === data.id ? data : label),
      })))
      setLabelDraft({ id: null, name: '', color: defaultTagColor })
    }
    setSaving(false)
  }

  const deleteWorkspaceLabel = async (labelId, labelName, taskCount) => {
    if (!supabase || !activeWorkspaceId) return
    if (taskCount > 0 && !window.confirm(
      `Delete "${labelName}"? It will also be removed from ${taskCount} ${taskCount === 1 ? 'task' : 'tasks'}.`,
    )) return
    setSaving(true)
    setError('')
    const { error: deleteError } = await supabase
      .from('workspace_labels')
      .delete()
      .eq('id', labelId)
      .eq('workspace_id', activeWorkspaceId)

    if (deleteError) {
      setError(`Could not delete tag: ${deleteError.message}`)
    } else {
      setWorkspaceLabels((current) => current.filter((label) => label.id !== labelId))
      if (labelFilter === labelId) setLabelFilter('')
      setLabelDraft((current) => current.id === labelId
        ? { id: null, name: '', color: defaultTagColor }
        : current)
      await loadTasks()
    }
    setSaving(false)
  }

  const loadTaskComments = useCallback(async (taskId, workspaceId) => {
    if (!supabase) return
    const requestId = ++commentsRequestId.current
    try {
      const { data, error: commentsError } = await supabase
        .from('task_comments')
        .select('id, user_id, author_name, body, created_at')
        .eq('task_id', taskId)
        .eq('workspace_id', workspaceId)
        .order('created_at', { ascending: true })
      if (requestId !== commentsRequestId.current) return
      if (commentsError) {
        setError(`Could not load comments: ${commentsError.message}`)
      } else {
        setComments(data ?? [])
      }
    } catch (commentsError) {
      if (requestId === commentsRequestId.current) {
        setError(`Could not load comments: ${commentsError.message}`)
      }
    } finally {
      if (requestId === commentsRequestId.current) setCommentsLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!supabase || !userId || !activeWorkspaceId) return undefined

    let active = true
    let refreshTimer
    let refreshWorkspaceList = false
    const workspaceId = activeWorkspaceId
    const realtimeError = 'Live updates are unavailable. Reload the page to sync the latest changes.'
    const scheduleRefresh = (includeWorkspaceList = false) => {
      refreshWorkspaceList = refreshWorkspaceList || includeWorkspaceList
      window.clearTimeout(refreshTimer)
      refreshTimer = window.setTimeout(async () => {
        if (!active) return

        if (refreshWorkspaceList) {
          refreshWorkspaceList = false
          const { data, error: workspaceError } = await fetchWorkspaces(userId)
          if (!active) return
          if (workspaceError) setError(`Could not refresh workspaces: ${workspaceError.message}`)
          else {
            const availableWorkspaces = data ?? []
            setWorkspaces(availableWorkspaces)
            if (!availableWorkspaces.some((workspace) => workspace.id === workspaceId)) {
              const fallbackWorkspaceId = availableWorkspaces.find((workspace) =>
                workspace.owner_id === userId && workspace.name === 'Personal',
              )?.id ?? availableWorkspaces[0]?.id ?? null
              activeWorkspaceIdRef.current = fallbackWorkspaceId
              setActiveWorkspaceId(fallbackWorkspaceId)
              setActiveView('board')
              setQuery('')
              setLabelFilter('')
              setTasks([])
              setWorkspaceMembers([])
              setWorkspaceLabels([])
              setComments([])
              setCommentsLoading(false)
              commentsRequestId.current += 1
              setModalOpen(false)
              setEditingTask(null)
              setLoading(Boolean(fallbackWorkspaceId))
            }
          }
        }

        await loadWorkspaceData(workspaceId)
        if (active && modalOpen && editingTask?.id) {
          await loadTaskComments(editingTask.id, workspaceId)
        }
      }, 120)
    }

    let channel = supabase.channel(`workspace-live:${userId}:${workspaceId}`)
    const workspaceTables = [
      'tasks',
      'task_workspace_assignees',
      'task_labels',
      'workspace_labels',
      'task_comments',
    ]
    for (const table of workspaceTables) {
      channel = channel.on('postgres_changes', {
        event: '*',
        schema: 'public',
        table,
        filter: `workspace_id=eq.${workspaceId}`,
      }, () => scheduleRefresh())
    }
    channel = channel
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'workspace_members',
        filter: `workspace_id=eq.${workspaceId}`,
      }, () => scheduleRefresh())
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'workspace_members',
        filter: `user_id=eq.${userId}`,
      }, () => scheduleRefresh(true))
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'workspaces',
        filter: `id=eq.${workspaceId}`,
      }, () => scheduleRefresh(true))
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'workspaces',
        filter: `owner_id=eq.${userId}`,
      }, () => scheduleRefresh(true))
      .subscribe((status) => {
        if (!active) return
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setError(realtimeError)
        } else if (status === 'SUBSCRIBED') {
          setError((currentError) => currentError === realtimeError ? '' : currentError)
        }
      })

    return () => {
      active = false
      window.clearTimeout(refreshTimer)
      void supabase.removeChannel(channel)
    }
  }, [
    userId,
    activeWorkspaceId,
    loadWorkspaceData,
    loadTaskComments,
    modalOpen,
    editingTask?.id,
  ])

  const openEditTask = (task) => {
    setEditingTask(task)
    setTaskDraft({
      title: task.title,
      description: task.description ?? '',
      status: task.status,
      priority: task.priority ?? 'normal',
      due_date: task.due_date ?? '',
      assigneeIds: activeWorkspace?.type === 'work'
        ? (task.assignees ?? []).map((member) => member.user_id)
        : [],
      labelIds: (task.labels ?? []).map((label) => label.id),
    })
    setMemberSearch('')
    setComments([])
    setCommentsLoading(true)
    setCommentDraft('')
    setModalOpen(true)
    void loadTaskComments(task.id, activeWorkspaceId)
  }

  const saveTask = async (event) => {
    event.preventDefault()
    if (!supabase) {
      setError('Connect Supabase before creating tasks.')
      return
    }
    if (!user || !activeWorkspaceId) {
      setError('Start a session and select a workspace before creating tasks.')
      return
    }
    if (!taskDraft.title.trim()) return

    setSaving(true)
    setError('')
    const taskData = {
      title: taskDraft.title.trim(),
      description: taskDraft.description.trim() || null,
      status: taskDraft.status,
      priority: taskDraft.priority,
      due_date: taskDraft.due_date || null,
      workspace_id: activeWorkspaceId,
    }
    let taskId = editingTask?.id
    if (editingTask) {
      const { error: updateError } = await supabase
        .from('tasks')
        .update(taskData)
        .eq('id', editingTask.id)
        .eq('workspace_id', activeWorkspaceId)
      if (updateError) {
        setError(`Could not save task: ${updateError.message}`)
        setSaving(false)
        return
      }
    } else {
      const { data, error: insertError } = await supabase
        .from('tasks')
        .insert({ ...taskData, user_id: user.id })
        .select('id')
        .single()
      if (insertError) {
        setError(`Could not save task: ${insertError.message}`)
        setSaving(false)
        return
      }
      taskId = data.id
      setEditingTask({ id: taskId, ...taskData })
    }

    const linkError = await syncTaskLinks(
      taskId,
      activeWorkspaceId,
      activeWorkspace?.type === 'work'
        ? taskDraft.assigneeIds.filter((assigneeId) => assigneeId !== (editingTask?.user_id ?? user.id))
        : [],
      taskDraft.labelIds,
    )
    if (linkError) {
      await loadTasks()
      setError(`Task saved, but assignments or labels could not be updated: ${linkError.message}`)
      setSaving(false)
      return
    }

    setModalOpen(false)
    setSaving(false)
    await loadTasks()
  }

  const addComment = async () => {
    const body = commentDraft.trim()
    if (!supabase || !user || !editingTask || !body) return
    setSaving(true)
    setError('')
    const { data, error: insertError } = await supabase
      .from('task_comments')
      .insert({
        task_id: editingTask.id,
        workspace_id: activeWorkspaceId,
        user_id: user.id,
        author_name: profileName || user.email || 'Workspace member',
        body,
      })
      .select('id, user_id, author_name, body, created_at')
      .single()

    if (insertError) {
      setError(`Could not add comment: ${insertError.message}`)
    } else {
      setComments((current) => [...current, data])
      setCommentDraft('')
    }
    setSaving(false)
  }

  const deleteTask = async () => {
    if (!supabase || !user || !activeWorkspaceId || !editingTask) return
    setSaving(true)
    const { error: deleteError } = await supabase
      .from('tasks')
      .delete()
      .eq('id', editingTask.id)
      .eq('workspace_id', activeWorkspaceId)

    if (deleteError) {
      setError(`Could not delete task: ${deleteError.message}`)
      setSaving(false)
      return
    }

    setModalOpen(false)
    setSaving(false)
    await loadTasks()
  }

  const moveTask = async (taskId, status) => {
    const task = tasks.find((item) => item.id === taskId)
    if (!task || task.status === status || !supabase || !user || !activeWorkspaceId) return
    setError('')
    setTasks((current) => current.map((item) => item.id === taskId ? { ...item, status } : item))
    const { error: updateError } = await supabase
      .from('tasks')
      .update({ status })
      .eq('id', taskId)
      .eq('workspace_id', activeWorkspaceId)

    if (updateError) {
      setTasks((current) => current.map((item) => item.id === taskId ? { ...item, status: task.status } : item))
      setError(`Could not move task: ${updateError.message}`)
    }
  }

  const handleAccountSubmit = async (event) => {
    event.preventDefault()
    if (!supabase) {
      setError('Connect Supabase before using account features.')
      return
    }
    const formData = new FormData(event.currentTarget)
    const email = String(formData.get('email') ?? '').trim()
    const password = String(formData.get('password') ?? '')
    const mode = String(formData.get('mode') ?? 'create')
    setSaving(true)
    setError('')
    setAccountMessage('')

    const result = mode === 'create'
      ? await supabase.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: window.location.origin },
      })
      : await supabase.auth.signInWithPassword({ email, password })

    if (result.error) {
      setError(`Account ${mode === 'create' ? 'creation' : 'sign in'} failed: ${result.error.message}`)
      setSaving(false)
      return
    }

    if (mode === 'create' && !result.data.session) {
      setAccountMessage('Account created. Confirm your email, then sign in. Guest tasks remain separate from this account.')
      setSaving(false)
      return
    }

    setAccountOpen(false)
    setAccountMessage('')
    setSaving(false)
  }

  const saveProfile = async (event) => {
    event.preventDefault()
    if (!supabase || !user || user.is_anonymous) {
      setError('Only signed-in accounts can edit a name.')
      return
    }
    const formData = new FormData(event.currentTarget)
    const firstName = String(formData.get('first_name') ?? '').trim()
    const lastName = String(formData.get('last_name') ?? '').trim()
    setSaving(true)
    setError('')
    setAccountMessage('')

    try {
      const { data: { session }, error: sessionError } = await supabase.auth.getSession()
      if (sessionError) {
        setError(`Could not verify your sign-in session: ${sessionError.message}`)
        return
      }

      if (!session) {
        setUser(null)
        setError('Your sign-in session has expired. Sign in again to save your name.')
        return
      }
      if (session.user.id !== user.id) {
        setUser(session.user)
        setError('Your active account changed. Reopen your profile and try again.')
        return
      }

      const { data, error: profileError } = await supabase.auth.updateUser({
        data: { first_name: firstName, last_name: lastName },
      })
      if (profileError) {
        if (profileError.name === 'AuthSessionMissingError') {
          const { data: { session: currentSession }, error: sessionLookupError } = await supabase.auth.getSession()
          if (!sessionLookupError) setUser(currentSession?.user ?? null)
          setError(sessionLookupError
            ? `Could not save your name: ${profileError.message}. Could not verify the current session: ${sessionLookupError.message}`
            : currentSession
              ? `Could not save your name: ${profileError.message}`
              : 'Your sign-in session has expired. Sign in again to save your name.')
        } else {
          setError(`Could not save your name: ${profileError.message}`)
        }
        return
      }

      setUser(data.user)
      if (activeWorkspaceId) {
        const { data: members, error: membersError } = await supabase.rpc(
          'get_workspace_members',
          { target_workspace_id: activeWorkspaceId },
        )
        if (membersError) setError(`Name saved, but workspace members could not be refreshed: ${membersError.message}`)
        else setWorkspaceMembers(members ?? [])
      }
      setAccountMessage('Your name has been saved.')
    } catch (saveError) {
      setError(`Could not save your name: ${saveError.message}`)
    } finally {
      setSaving(false)
    }
  }

  const signOut = async () => {
    const { error: signOutError } = await supabase.auth.signOut()
    if (signOutError) {
      setError(`Could not sign out: ${signOutError.message}`)
      return
    }
    setAccountOpen(false)
    setAuthLoading(true)
    try {
      await createGuestSession()
    } catch (guestError) {
      setError(`Could not start a new guest session: ${guestError.message}`)
    }
    setAuthLoading(false)
  }

  const activeCount = viewTasks.filter((task) => task.status !== 'done').length

  if (authLoading) {
    return (
      <main className="startup-state">
        <div className="startup-mark"><Icon name="board" size={24} /></div>
        <span className="spinner" />
        <p>Opening your workspace…</p>
      </main>
    )
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#" aria-label="Kanban Task Board home">
          <span className="brand-mark"><Icon name="board" size={20} /></span>
          <span>Kanban Task Board</span>
        </a>

        <WorkspacePicker
          variant="sidebar-workspace-picker"
          workspaces={workspaces}
          activeWorkspace={activeWorkspace}
          isLoading={loading}
          isOpen={workspaceMenuOpen}
          onToggle={() => setWorkspaceMenuOpen((open) => !open)}
          onSelect={selectWorkspace}
          onCreate={openWorkspaceModal}
        />

        <nav className="side-nav" aria-label="Main navigation">
          <span className="nav-label">WORKSPACE</span>
          <button className={`nav-link ${activeView === 'board' ? 'active' : ''}`} type="button" onClick={() => setActiveView('board')}><Icon name="board" size={18} /> Board <span className="nav-count">{workspaceTasks.length}</span></button>
          <button className={`nav-link ${activeView === 'my_tasks' ? 'active' : ''}`} type="button" onClick={() => { setActiveView('my_tasks'); setQuery('') }}><Icon name="user" size={18} /> My tasks <span className="nav-count">{myTasks.length}</span></button>
          <span className="nav-label projects-label">YOUR SPACE</span>
          <button className="nav-link" type="button" onClick={() => openNewTask()} disabled={!user || !activeWorkspaceId}><Icon name="plus" size={18} /> New task</button>
        </nav>

        <div className="sidebar-bottom">
          <div className="focus-card">
            <span className="focus-icon"><Icon name="check" size={16} /></span>
            <strong>Make room for good work.</strong>
            <p>A little progress, every day.</p>
          </div>
          <button className="profile-button" type="button" onClick={() => setAccountOpen(true)} disabled={!supabase}>
            <span className="profile-avatar">{avatarInitial.toUpperCase()}</span>
            <span className="profile-copy"><strong>{accountLabel}</strong><small>{user?.is_anonymous ? 'Guest account' : 'Your account'}</small></span>
            <Icon name="dots" size={18} />
          </button>
        </div>
      </aside>

      <main className="main-content" id="board">
        <header className="topbar">
          <div className="topbar-leading">
            <WorkspacePicker
              variant="header-workspace-picker"
              workspaces={workspaces}
              activeWorkspace={activeWorkspace}
              isLoading={loading}
              isOpen={workspaceMenuOpen}
              onToggle={() => setWorkspaceMenuOpen((open) => !open)}
              onSelect={selectWorkspace}
              onCreate={openWorkspaceModal}
            />
            <div className="breadcrumb"><span>{activeWorkspace?.name ?? 'Workspace'}</span><span className="breadcrumb-slash">/</span><strong>{activeView === 'my_tasks' ? 'My Tasks' : 'Board'}</strong></div>
          </div>
          <div className="topbar-actions">
            <div className="presence"><span className="presence-dot" />{error ? 'Needs attention' : loading ? 'Syncing changes' : isSupabaseConfigured ? 'All changes saved' : 'Not connected'}</div>
            <button className="avatar-button" type="button" onClick={() => setAccountOpen(true)} aria-label="Open account settings" disabled={!supabase}>
              {avatarInitial.toUpperCase()}
            </button>
          </div>
        </header>

        <section className="board-heading">
          <div>
            <div className="eyebrow"><span className="eyebrow-line" />{activeWorkspace?.type === 'work' ? 'WORKSPACE' : 'YOUR PROJECTS'}</div>
            <h1>{activeView === 'my_tasks' ? <>Your tasks<span className="heading-period">.</span></> : <>Good work,<br className="mobile-break" /> in progress<span className="heading-period">.</span></>}</h1>
            <p className="board-subtitle">{activeView === 'my_tasks' ? 'The work assigned to you in this workspace.' : `A little structure for the things you want to get done${activeWorkspace ? ` in ${activeWorkspace.name}` : ''}.`}</p>
          </div>
          <button className="primary-button" type="button" onClick={() => openNewTask()} disabled={!user || !activeWorkspaceId}>
            <Icon name="plus" size={18} /> New task
          </button>
        </section>

        {!isSupabaseConfigured && (
          <section className="notice setup-notice">
            <span className="notice-icon"><Icon name="cloud" size={18} /></span>
            <div><strong>Connect your Supabase project</strong><p>Set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> in your deployment's build variables. For local development, set them in <code>.env.local</code> and restart the dev server.</p></div>
          </section>
        )}

        {error && (
          <section className="notice error-notice" role="alert">
            <span className="notice-icon"><Icon name="alert" size={18} /></span>
            <div><strong>Something needs your attention</strong><p>{error}</p></div>
            <button className="icon-button" type="button" aria-label="Dismiss error" onClick={() => setError('')}><Icon name="close" size={17} /></button>
          </section>
        )}

        <div className="board-toolbar">
          <div className="board-stats"><span className="stats-indicator" /> {activeCount} active task{activeCount === 1 ? '' : 's'} <span className="stats-divider">·</span> {viewTasks.length} total</div>
          <label className="search-field">
            <Icon name="search" size={17} />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find a task..." aria-label="Find a task" />
            {query && <button type="button" onClick={() => setQuery('')} aria-label="Clear search"><Icon name="close" size={15} /></button>}
          </label>
        </div>

        <div className="board-context-row">
          {activeWorkspace?.type === 'work' ? (
            <div className="team-overview">
              <span className="context-label">WORKSPACE MEMBERS</span>
              <div className="team-avatar-list">
                {workspaceMembers.slice(0, 6).map((member) => (
                  <MemberAvatar key={member.user_id} member={member} />
                ))}
                {workspaceMembers.length > 6 && <span className="team-overflow">+{workspaceMembers.length - 6}</span>}
              </div>
              <button className="quiet-button" type="button" onClick={openTeamManager}>Invite members</button>
            </div>
          ) : (
            <div className="private-workspace-note">
              <Icon name="lock" size={14} /> Private workspace · only you can access it
            </div>
          )}
          <div className="label-filter-tools">
            <label className="label-filter">
              <span className="context-label">TAG</span>
              <select value={labelFilter} onChange={(event) => setLabelFilter(event.target.value)} aria-label="Filter tasks by label">
                <option value="">All labels</option>
                {workspaceLabels.map((label) => <option value={label.id} key={label.id}>{label.name}</option>)}
              </select>
            </label>
            <button className="quiet-button" type="button" onClick={openLabelsManager}>Manage tags</button>
          </div>
        </div>

        <section className="board-columns" aria-label="Task board">
          {columns.map((column) => {
            const columnTasks = filteredTasks.filter((task) => task.status === column.id)
            return (
              <section
                className={`board-column column-${column.color}`}
                key={column.id}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault()
                  if (draggedTaskId) moveTask(draggedTaskId, column.id)
                  setDraggedTaskId(null)
                }}
              >
                <header className="column-heading">
                  <span className="column-dot" />
                  <h2>{column.label}</h2>
                  <span className="column-count">{columnTasks.length}</span>
                  <button className="column-add" type="button" aria-label={`Add task to ${column.label}`} onClick={() => openNewTask(column.id)} disabled={!user || !activeWorkspaceId}><Icon name="plus" size={17} /></button>
                </header>
                <div className="task-list">
                  {loading ? (
                    <div className="skeleton-card"><span /><span /><span /></div>
                  ) : columnTasks.length ? columnTasks.map((task) => (
                    <article
                      className={`task-card ${draggedTaskId === task.id ? 'is-dragging' : ''}`}
                      key={task.id}
                      draggable
                      onDragStart={() => setDraggedTaskId(task.id)}
                      onDragEnd={() => setDraggedTaskId(null)}
                      onClick={() => openEditTask(task)}
                    >
                      <div className="task-card-top">
                        <span className={`priority priority-${task.priority ?? 'normal'}`}><span />{task.priority ?? 'normal'}</span>
                        <button className="task-more" type="button" aria-label={`Edit ${task.title}`} onClick={(event) => { event.stopPropagation(); openEditTask(task) }}><Icon name="dots" size={17} /></button>
                      </div>
                      <h3>{task.title}</h3>
                      {task.description && <p className="task-description">{task.description}</p>}
                      {!!task.labels?.length && (
                        <div className="task-label-list">
                          {task.labels.map((label) => (
                            <span
                              className="task-label"
                              key={label.id}
                              style={{ '--label-color': label.color }}
                            >
                              {label.name}
                            </span>
                          ))}
                        </div>
                      )}
                      <div className="task-card-footer">
                        {task.due_date ? (
                          <span className={`due-date ${getDueDateUrgency(task.due_date, task.status)?.className ?? ''}`}>
                            <Icon name="calendar" size={14} /> {getDueDateUrgency(task.due_date, task.status)?.label ?? formatDueDate(task.due_date)}
                          </span>
                        ) : <span className="task-created">{new Date(task.created_at).toLocaleDateString('en', { month: 'short', day: 'numeric' })}</span>}
                        {!!task.assignees?.length && (
                          <div className="task-assignee-avatars" aria-label={`Assigned to ${task.assignees.map((member) => member.name).join(', ')}`}>
                            {task.assignees.slice(0, 4).map((member) => (
                              <MemberAvatar key={member.user_id} member={member} small />
                            ))}
                            {task.assignees.length > 4 && <span className="assignee-overflow">+{task.assignees.length - 4}</span>}
                          </div>
                        )}
                        <span className="task-owner" aria-label={task.user_id === user?.id ? 'Created by you' : 'Created by a workspace member'}>{task.user_id === user?.id ? user?.email?.slice(0, 1).toUpperCase() ?? 'G' : 'M'}</span>
                      </div>
                    </article>
                  )) : (
                    <div className="column-empty">
                      <span className="empty-mark"><Icon name={column.id === 'done' ? 'check' : 'plus'} size={16} /></span>
                      <p>{query ? 'No matching tasks' : 'Nothing here yet'}</p>
                      {!query && <button type="button" onClick={() => openNewTask(column.id)} disabled={!user || !activeWorkspaceId}>Add a task</button>}
                    </div>
                  )}
                  {!loading && columnTasks.length > 0 && (
                    <button className="add-task-inline" type="button" onClick={() => openNewTask(column.id)} disabled={!user || !activeWorkspaceId}><Icon name="plus" size={16} /> Add task</button>
                  )}
                </div>
              </section>
            )
          })}
        </section>
        <footer className="board-footer"><span>Move tasks by dragging them between columns</span><span className="keyboard-hint"><Icon name="lock" size={13} />{activeWorkspace?.type === 'work' ? 'Visible to invited workspace members' : 'Private to you'}</span></footer>
      </main>

      {modalOpen && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setModalOpen(false) }}>
          <form className={`task-modal ${editingTask ? 'task-detail-modal' : ''}`} onSubmit={saveTask}>
            <div className="modal-heading">
              <div><span className="modal-kicker">{editingTask ? 'TASK DETAILS' : 'A NEW THING'}</span><h2>{editingTask ? 'Edit task' : 'Create a task'}</h2></div>
              <button className="icon-button" type="button" aria-label="Close dialog" onClick={() => setModalOpen(false)}><Icon name="close" /></button>
            </div>
            <label className="form-field"><span>Task name</span><input autoFocus required maxLength={160} placeholder="What needs to get done?" value={taskDraft.title} onChange={(event) => setTaskDraft({ ...taskDraft, title: event.target.value })} /></label>
            <label className="form-field"><span>Description <small>Optional</small></span><textarea rows="3" maxLength={2000} placeholder="Add a few details..." value={taskDraft.description} onChange={(event) => setTaskDraft({ ...taskDraft, description: event.target.value })} /></label>
            <div className="form-row">
              <label className="form-field"><span>Status</span><select value={taskDraft.status} onChange={(event) => setTaskDraft({ ...taskDraft, status: event.target.value })}>{columns.map((column) => <option value={column.id} key={column.id}>{column.label}</option>)}</select></label>
              <label className="form-field"><span>Priority</span><select value={taskDraft.priority} onChange={(event) => setTaskDraft({ ...taskDraft, priority: event.target.value })}>{priorities.map((priority) => <option value={priority} key={priority}>{priority[0].toUpperCase() + priority.slice(1)}</option>)}</select></label>
            </div>
            <label className="form-field due-field"><span>Due date <small>Optional</small></span><input type="date" value={taskDraft.due_date} onChange={(event) => setTaskDraft({ ...taskDraft, due_date: event.target.value })} /></label>
            {activeWorkspace?.type === 'work' && (
              <section className="task-detail-section">
                <div className="task-section-heading">
                  <strong>Assignees</strong>
                  <button className="inline-manage" type="button" onClick={openTeamManager}>Invite members</button>
                </div>
                <label className="form-field member-search-field">
                  <span>Search workspace members by name</span>
                  <input
                    type="search"
                    value={memberSearch}
                    onChange={(event) => setMemberSearch(event.target.value)}
                    placeholder="Search members..."
                    aria-label="Search workspace members by name"
                  />
                </label>
                {matchingTaskMembers.length ? (
                  <div className="selection-grid">
                    {matchingTaskMembers.map((member) => (
                      <label className={`selection-option ${member.user_id === taskCreatorId ? 'selection-option-fixed' : ''}`} key={member.user_id}>
                        <input
                          type="checkbox"
                          checked={member.user_id === taskCreatorId || taskDraft.assigneeIds.includes(member.user_id)}
                          disabled={member.user_id === taskCreatorId}
                          onChange={(event) => setTaskDraft((current) => ({
                            ...current,
                            assigneeIds: event.target.checked
                              ? [...new Set([...current.assigneeIds, member.user_id])]
                              : current.assigneeIds.filter((id) => id !== member.user_id),
                          }))}
                        />
                        <MemberAvatar member={member} small />
                        <span>{member.name}{member.user_id === taskCreatorId ? ' · creator' : ''}</span>
                      </label>
                    ))}
                  </div>
                ) : <p className="selection-empty">No workspace members match that name.</p>}
              </section>
            )}
            <section className="task-detail-section">
              <div className="task-section-heading">
                <strong>Tags</strong>
                <button className="inline-manage" type="button" onClick={openLabelsManager}>Manage tags</button>
              </div>
              {workspaceLabels.length ? (
                <div className="selection-grid">
                  {workspaceLabels.map((label) => (
                    <label className="selection-option" key={label.id}>
                      <input
                        type="checkbox"
                        checked={taskDraft.labelIds.includes(label.id)}
                        onChange={(event) => setTaskDraft((current) => ({
                          ...current,
                          labelIds: event.target.checked
                            ? [...current.labelIds, label.id]
                            : current.labelIds.filter((id) => id !== label.id),
                        }))}
                      />
                      <span className="label-swatch" style={{ backgroundColor: label.color }} />
                      <span>{label.name}</span>
                    </label>
                  ))}
                </div>
              ) : <p className="selection-empty">Create tags to organize this task.</p>}
            </section>
            {editingTask && (
              <section className="comments-section">
                <div className="task-section-heading">
                  <strong>Comments</strong>
                  <span>{comments.length}</span>
                </div>
                <div className="comment-list" aria-live="polite">
                  {commentsLoading ? <p className="selection-empty">Loading comments…</p> : comments.length ? (
                    comments.map((comment) => (
                      <article className="comment-item" key={comment.id}>
                        <div className="comment-meta">
                          <strong>{comment.author_name}</strong>
                          <time dateTime={comment.created_at}>{formatCommentTime(comment.created_at)}</time>
                        </div>
                        <p>{comment.body}</p>
                      </article>
                    ))
                  ) : <p className="selection-empty">No comments yet.</p>}
                </div>
                <label className="form-field comment-entry">
                  <span>Add a comment</span>
                  <textarea
                    rows="2"
                    maxLength={2000}
                    value={commentDraft}
                    onChange={(event) => setCommentDraft(event.target.value)}
                    placeholder="Write a comment..."
                  />
                </label>
                <button className="secondary-button comment-submit" type="button" onClick={addComment} disabled={saving || !commentDraft.trim()}>
                  {saving ? 'Saving…' : 'Post comment'}
                </button>
              </section>
            )}
            {error && <p className="account-error" role="alert">{error}</p>}
            <div className="modal-actions">
              {editingTask && <button className="delete-button" type="button" onClick={deleteTask} disabled={saving}><Icon name="trash" size={16} /> Delete</button>}
              <button className="secondary-button" type="button" onClick={() => setModalOpen(false)}>Cancel</button>
              <button className="primary-button" type="submit" disabled={saving || !taskDraft.title.trim()}>{saving ? 'Saving…' : editingTask ? 'Save changes' : 'Create task'}</button>
            </div>
          </form>
        </div>
      )}

      {workspaceModalOpen && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setWorkspaceModalOpen(false) }}>
          <form className="task-modal workspace-modal" onSubmit={createWorkspace}>
            <div className="modal-heading">
              <div><span className="modal-kicker">A NEW SPACE</span><h2>Create a workspace</h2></div>
              <button className="icon-button" type="button" aria-label="Close dialog" onClick={() => setWorkspaceModalOpen(false)}><Icon name="close" /></button>
            </div>
            <p className="account-intro">Every account keeps a private Personal workspace. Choose whether this additional workspace is private or shareable by invitation.</p>
            <label className="form-field">
              <span>Workspace name</span>
              <input autoFocus required maxLength={60} placeholder="e.g. Product team, Home projects" value={workspaceDraft.name} onChange={(event) => setWorkspaceDraft({ ...workspaceDraft, name: event.target.value })} />
            </label>
            <fieldset className="workspace-visibility-field">
              <legend>Workspace access</legend>
              <div className="workspace-visibility-toggle" role="group" aria-label="Workspace access">
                <button
                  className={`workspace-visibility-option ${workspaceDraft.type === 'personal' ? 'selected' : ''}`}
                  type="button"
                  aria-pressed={workspaceDraft.type === 'personal'}
                  onClick={() => setWorkspaceDraft((current) => ({ ...current, type: 'personal' }))}
                >
                  <Icon name="lock" size={16} />
                  <span><strong>Private</strong><small>Only you can access it</small></span>
                </button>
                <button
                  className={`workspace-visibility-option ${workspaceDraft.type === 'work' ? 'selected' : ''}`}
                  type="button"
                  aria-pressed={workspaceDraft.type === 'work'}
                  onClick={() => setWorkspaceDraft((current) => ({ ...current, type: 'work' }))}
                >
                  <Icon name="work" size={16} />
                  <span><strong>Public</strong><small>Invite members to share it</small></span>
                </button>
              </div>
              <p className="workspace-visibility-note">Public workspaces are invite-only; they are not visible to everyone.</p>
            </fieldset>
            {error && <p className="account-error" role="alert">{error}</p>}
            <div className="modal-actions">
              <button className="secondary-button" type="button" onClick={() => setWorkspaceModalOpen(false)}>Cancel</button>
              <button className="primary-button" type="submit" disabled={saving || !workspaceDraft.name.trim()}>{saving ? 'Creating…' : 'Create workspace'}</button>
            </div>
          </form>
        </div>
      )}

      {teamModalOpen && (
        <TeamManagerDialog
          title="Team members"
          description="Invite app accounts to this public workspace by email. New users join after accepting their Supabase email invitation."
          email={inviteEmail}
          onEmailChange={setInviteEmail}
          members={workspaceMembers}
          canInvite={Boolean(user)}
          message={inviteMessage}
          onSubmit={inviteWorkspaceMember}
          saving={saving}
          error={error}
          onClose={() => setTeamModalOpen(false)}
        />
      )}

      {labelsModalOpen && (
        <TagManagerDialog
          title="Workspace tags"
          description="Create and customize tags for this workspace. See how many tasks use each tag."
          items={workspaceLabels}
          tasks={tasks}
          draft={labelDraft}
          onDraftChange={setLabelDraft}
          onSubmit={saveWorkspaceLabel}
          onDelete={deleteWorkspaceLabel}
          onEdit={(item) => setLabelDraft({ id: item.id, name: item.name, color: item.color })}
          onCancelEdit={() => setLabelDraft({ id: null, name: '', color: defaultTagColor })}
          saving={saving}
          error={error}
          onClose={() => setLabelsModalOpen(false)}
        />
      )}

      {accountOpen && (
        <AccountDialog
          user={user}
          saving={saving}
          error={error}
          message={accountMessage}
          onClose={() => setAccountOpen(false)}
          onSubmit={handleAccountSubmit}
          onSaveProfile={saveProfile}
          onSignOut={signOut}
          onClearMessage={() => setAccountMessage('')}
        />
      )}
    </div>
  )
}

function WorkspacePicker({
  variant,
  workspaces,
  activeWorkspace,
  isLoading,
  isOpen,
  onToggle,
  onSelect,
  onCreate,
}) {
  return (
    <div className={`workspace-picker ${variant}`}>
      <button className="workspace-switcher" type="button" onClick={onToggle} disabled={!activeWorkspace} aria-expanded={isOpen} aria-haspopup="menu">
        <span className={`workspace-avatar ${activeWorkspace?.type === 'work' ? 'workspace-avatar-work' : ''}`}>
          <Icon name={activeWorkspace?.type === 'work' ? 'work' : 'home'} size={16} />
        </span>
        <span className="workspace-copy">
          <strong>{activeWorkspace?.name ?? (isLoading ? 'Loading workspace' : isSupabaseConfigured ? 'Workspace unavailable' : 'Connect Supabase')}</strong>
          <small>{activeWorkspace ? activeWorkspace.type === 'work' ? 'Public · invite-only' : 'Private workspace' : isLoading ? 'Please wait' : 'Workspace setup required'}</small>
        </span>
        <Icon name="chevron" size={16} />
      </button>
      {isOpen && (
        <div className="workspace-menu">
          <span className="workspace-menu-title">YOUR WORKSPACES</span>
          {workspaces.map((workspace) => (
            <button
              className={`workspace-menu-item ${workspace.id === activeWorkspace?.id ? 'selected' : ''}`}
              type="button"
              key={workspace.id}
              onClick={() => onSelect(workspace.id)}
            >
              <span className={`workspace-option-icon ${workspace.type === 'work' ? 'workspace-option-work' : ''}`}><Icon name={workspace.type === 'work' ? 'work' : 'home'} size={15} /></span>
              <span className="workspace-option-copy"><strong>{workspace.name}</strong><small>{workspace.type === 'work' ? 'Public · invite-only' : 'Private'}</small></span>
              {workspace.id === activeWorkspace?.id && <Icon name="check" size={15} />}
            </button>
          ))}
          <button className="workspace-create-button" type="button" onClick={onCreate}><Icon name="plus" size={16} /> Create workspace</button>
        </div>
      )}
    </div>
  )
}

function getInitials(name) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()
}

function formatCommentTime(value) {
  return new Intl.DateTimeFormat('en', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(value))
}

function MemberAvatar({ member, small = false }) {
  return (
    <span
      className={`member-avatar ${small ? 'member-avatar-small' : ''}`}
      title={member.name}
      aria-label={member.name}
    >
      {getInitials(member.name)}
    </span>
  )
}

function TagManagerDialog({
  title,
  description,
  items,
  tasks,
  draft,
  onDraftChange,
  onSubmit,
  onDelete,
  onEdit,
  onCancelEdit,
  saving,
  error,
  onClose,
}) {
  return (
    <div className="modal-backdrop collection-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="task-modal collection-manager-modal">
        <div className="modal-heading">
          <div><span className="modal-kicker">TASK ORGANIZATION</span><h2>{title}</h2></div>
          <button className="icon-button" type="button" aria-label="Close dialog" onClick={onClose}><Icon name="close" /></button>
        </div>
        <p className="account-intro">{description}</p>
        <form onSubmit={onSubmit}>
          <div className="collection-form-row">
            <label className="form-field">
              <span>Tag name</span>
              <input
                autoFocus
                required
                maxLength={80}
                value={draft.name}
                onChange={(event) => onDraftChange({ ...draft, name: event.target.value })}
                placeholder="e.g. Bug"
              />
            </label>
            <fieldset className="form-field color-field">
              <legend>Tag color</legend>
              <div className="tag-color-picker" role="radiogroup" aria-label="Tag color">
                {tagColors.map((tagColor) => (
                  <button
                    className="tag-color-swatch"
                    key={tagColor.color}
                    type="button"
                    role="radio"
                    aria-label={tagColor.name}
                    aria-checked={draft.color === tagColor.color}
                    title={tagColor.name}
                    style={{ '--tag-color': tagColor.color }}
                    onClick={() => onDraftChange({ ...draft, color: tagColor.color })}
                  >
                    {draft.color === tagColor.color && <Icon name="check" size={15} />}
                  </button>
                ))}
              </div>
              {!tagColors.some((tagColor) => tagColor.color === draft.color) && (
                <small className="tag-color-note">This tag has a custom color. Choose a palette color to replace it.</small>
              )}
            </fieldset>
          </div>
          <div className="collection-form-actions">
            <button className="primary-button collection-add-button" type="submit" disabled={saving || !draft.name.trim()}>
              {saving ? 'Saving…' : draft.id ? 'Save changes' : 'Create tag'}
            </button>
            {draft.id && (
              <button className="secondary-button" type="button" onClick={onCancelEdit} disabled={saving}>
                Cancel edit
              </button>
            )}
          </div>
        </form>
        {error && <p className="account-error" role="alert">{error}</p>}
        <div className="collection-list">
          <strong>Tags in this workspace</strong>
          {items.length ? items.map((item) => {
            const taskCount = tasks.filter((task) =>
              task.labels?.some((label) => label.id === item.id),
            ).length
            return (
              <div className="collection-item" key={item.id}>
                <span className="label-swatch" style={{ backgroundColor: item.color }} />
                <strong className="collection-item-name">{item.name}</strong>
                <span className="collection-usage">
                  {taskCount} {taskCount === 1 ? 'task' : 'tasks'}
                </span>
                <div className="collection-item-actions">
                  <button
                    className="collection-action"
                    type="button"
                    onClick={() => onEdit(item)}
                    disabled={saving}
                  >
                    Edit
                  </button>
                  <button
                    className="collection-action collection-remove"
                    type="button"
                    onClick={() => onDelete(item.id, item.name, taskCount)}
                    disabled={saving}
                  >
                    Delete
                  </button>
                </div>
              </div>
            )
          }) : <p className="selection-empty">No tags yet. Add one above to organize tasks.</p>}
        </div>
        <div className="modal-actions">
          <button className="secondary-button" type="button" onClick={onClose}>Done</button>
        </div>
      </section>
    </div>
  )
}

function TeamManagerDialog({
  title,
  description,
  email,
  onEmailChange,
  members,
  canInvite,
  message,
  onSubmit,
  saving,
  error,
  onClose,
}) {
  return (
    <div className="modal-backdrop collection-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="task-modal collection-manager-modal">
        <div className="modal-heading">
          <div><span className="modal-kicker">WORKSPACE MEMBERS</span><h2>{title}</h2></div>
          <button className="icon-button" type="button" aria-label="Close dialog" onClick={onClose}><Icon name="close" /></button>
        </div>
        <p className="account-intro">{description}</p>
        {canInvite ? (
          <form onSubmit={onSubmit}>
            <label className="form-field">
              <span>Member email</span>
              <input
                autoFocus
                type="email"
                required
                maxLength={254}
                value={email}
                onChange={(event) => onEmailChange(event.target.value)}
                placeholder="name@example.com"
              />
            </label>
            <button className="primary-button collection-add-button" type="submit" disabled={saving || !email.trim()}>
              {saving ? 'Sending…' : 'Invite by email'}
            </button>
          </form>
        ) : (
          <p className="selection-empty">Sign in with an email account to invite workspace members.</p>
        )}
        {message && <p className="account-message" role="status">{message}</p>}
        {error && <p className="account-error" role="alert">{error}</p>}
        <div className="collection-list">
          <strong>Current members</strong>
          {members.length ? members.map((member) => (
            <div className="collection-item" key={member.user_id}>
              <MemberAvatar member={member} small />
              <span className="workspace-member-copy"><strong>{member.name}</strong></span>
            </div>
          )) : <p className="selection-empty">No members found for this workspace.</p>}
        </div>
        <div className="modal-actions">
          <button className="secondary-button" type="button" onClick={onClose}>Done</button>
        </div>
      </section>
    </div>
  )
}

function AccountDialog({
  user,
  initialMode,
  saving,
  error,
  message,
  onClose,
  onSubmit,
  onSaveProfile,
  onSignOut,
  onClearMessage,
}) {
  const [showEmailForm, setShowEmailForm] = useState(!user)
  const [mode, setMode] = useState(initialMode ?? (user?.is_anonymous ? 'create' : 'sign-in'))
  const isShowingEmailForm = !user || (user.is_anonymous && showEmailForm)

  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="account-modal">
        <div className="modal-heading">
          <div>
            <span className="modal-kicker">YOUR ACCOUNT</span>
            <h2>
              {isShowingEmailForm
                ? mode === 'create' ? 'Create your account.' : 'Welcome back.'
                : user?.is_anonymous ? 'Guest account.' : 'Your profile.'}
            </h2>
          </div>
          <button className="icon-button" type="button" aria-label="Close dialog" onClick={onClose}><Icon name="close" /></button>
        </div>
        {isShowingEmailForm ? (
          <>
            <p className="account-intro">
              {user?.is_anonymous
                ? 'Email accounts are separate from this guest session. Guest tasks are not copied when you switch.'
                : 'Sign in or create an email account to access your workspace.'}
            </p>
            <form onSubmit={onSubmit}>
              <input type="hidden" name="mode" value={mode === 'create' ? 'create' : 'sign-in'} />
              <label className="form-field"><span>Email</span><input name="email" type="email" required autoComplete="email" placeholder="you@example.com" /></label>
              <label className="form-field"><span>Password</span><input name="password" type="password" minLength="8" required autoComplete={mode === 'create' ? 'new-password' : 'current-password'} placeholder="At least 8 characters" /></label>
              <button className="primary-button account-submit" type="submit" disabled={saving}>{saving ? 'Please wait…' : mode === 'create' ? 'Create account' : 'Sign in'}</button>
            </form>
            <button className="auth-switch" type="button" onClick={() => { setMode(mode === 'create' ? 'sign-in' : 'create'); onClearMessage() }}>
              {mode === 'create' ? 'Already have an account? Sign in' : 'New here? Create an account'}
            </button>
            {user?.is_anonymous && (
              <button className="auth-switch" type="button" onClick={() => { setShowEmailForm(false); onClearMessage() }}>
                Back to guest profile
              </button>
            )}
            {message && <p className="account-success" role="status">{message}</p>}
          </>
        ) : (
          <>
            {user.is_anonymous ? (
              <p className="account-intro">Guest tasks and workspaces are stored in Supabase. This browser keeps your anonymous session; clearing browser data or signing out can make this guest identity inaccessible.</p>
            ) : (
              <>
                <p className="account-intro">Signed in as <strong>{user.email ?? 'your account'}</strong></p>
                <form onSubmit={onSaveProfile}>
                  <label className="form-field"><span>First name</span><input name="first_name" autoComplete="given-name" maxLength={80} defaultValue={user.user_metadata?.first_name ?? ''} /></label>
                  <label className="form-field"><span>Last name</span><input name="last_name" autoComplete="family-name" maxLength={80} defaultValue={user.user_metadata?.last_name ?? ''} /></label>
                  <button className="primary-button account-submit" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save name'}</button>
                </form>
              </>
            )}
            {message && <p className="account-success" role="status">{message}</p>}
            {user.is_anonymous && (
              <button className="auth-switch" type="button" onClick={() => { setShowEmailForm(true); setMode('create'); onClearMessage() }}>
                Create an email account or sign in
              </button>
            )}
            <button className="sign-out-button" type="button" onClick={onSignOut}>Sign out</button>
          </>
        )}
        {error && <p className="account-error" role="alert">{error}</p>}
      </section>
    </div>
  )
}

export default App
