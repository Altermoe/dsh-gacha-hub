import type { Game, Page } from '../preferences.js'
import {
  accountId,
  applySampleImport,
  createDemoArchive,
  demoUids,
  ensureDemoAccount,
  genshinSyncDraws,
  mergeDemoDraws,
  type AccountId,
  type DemoAccount,
  type DemoArchive,
  type ImportSelection,
  type Player,
} from './demo.js'

export type SyncSource = 'local' | 'miyoushe' | 'link'

export const gameSyncSources: Record<Game, readonly SyncSource[]> = {
  genshin: ['local', 'miyoushe', 'link'],
  'star-rail': [],
}

interface SyncRole {
  uid: string
  region: 'gf' | 'qd'
}

interface SampleAccess {
  roles: readonly SyncRole[]
  activeUid?: string
  identity?: string
  interrupt?: boolean
}

const mainRole: SyncRole = { uid: demoUids.main, region: 'gf' }
const altRole: SyncRole = { uid: demoUids.alt, region: 'gf' }
const otherRole: SyncRole = { uid: demoUids.other, region: 'qd' }
const emptyRole: SyncRole = { uid: demoUids.empty, region: 'qd' }

const localAccess: SampleAccess = { roles: [mainRole], activeUid: mainRole.uid }

export const sampleLinks = {
  normal: 'https://wish.example/history',
  interrupted: 'https://wish.example/interrupted',
}

export function sampleLinkAccess(link: string): SampleAccess | undefined {
  if (link.trim() === sampleLinks.normal) return { roles: [altRole] }
  if (link.trim() === sampleLinks.interrupted) return { roles: [altRole], interrupt: true }
  return undefined
}

export function sampleMiyousheAccess(multiple: boolean): SampleAccess {
  return multiple
    ? { roles: [mainRole, otherRole, emptyRole], identity: 'sample-multiple' }
    : { roles: [mainRole], identity: 'sample-single' }
}

export function chooseSyncRole(
  { roles, activeUid }: SampleAccess,
  targetUid: string | undefined,
  rememberedUid: string | undefined,
  changeRole = false,
): SyncRole | undefined {
  if (roles.length === 1) return roles[0]
  if (changeRole) return undefined

  return (
    roles.find(({ uid }) => uid === activeUid) ??
    roles.find(({ uid }) => uid === targetUid) ??
    roles.find(({ uid }) => uid === rememberedUid)
  )
}

interface DemoView {
  page: Page | undefined
  player: Player | undefined
  account: AccountId | undefined
}

interface SyncRequest {
  id: number
  source: SyncSource
  player: Player | undefined
  targetUid: string | undefined
  changeRole: boolean
}

export type SyncPrompt =
  | { step: 'input' | 'identify'; request: SyncRequest }
  | { step: 'role'; request: SyncRequest; access: SampleAccess }
  | { step: 'blocked'; request: SyncRequest; reason: 'cancelled' | 'invalid' }

export type SyncTask =
  | { step: 'identify'; request: SyncRequest; access: SampleAccess }
  | { step: 'fetch'; request: SyncRequest; role: SyncRole; interrupt: boolean }

interface SyncSuccess {
  source: SyncSource
  at: string
}

type SyncStatus = { id: number; source: SyncSource } & (
  | { step: 'fetch' }
  | { step: 'done'; added: number; duplicates: number }
  | { step: 'failed'; role: SyncRole }
)

export interface AccountSync {
  status: SyncStatus
  lastSuccess: SyncSuccess | undefined
}

type Notice = { key: 'import.done' | 'export.done'; count: number } | { key: 'account.saved' }

interface DemoSession {
  archive: DemoArchive
  view: DemoView
  nextId: number
  prompt: SyncPrompt | undefined
  tasks: readonly SyncTask[]
  accountSync: ReadonlyMap<AccountId, AccountSync>
  rememberedRoles: ReadonlyMap<string, string>
  openedBySync: number | undefined
  notice: Notice | undefined
}

export type DemoEvent =
  | { type: 'navigate'; view: Partial<DemoView> }
  | { type: 'clear-notice' }
  | { type: 'save-account'; account: DemoAccount }
  | { type: 'import'; game: Game; selection: readonly ImportSelection[] }
  | { type: 'export'; count: number }
  | { type: 'start'; source: SyncSource; targetUid?: string | undefined; changeRole?: boolean }
  | { type: 'authorize'; access: SampleAccess | undefined }
  | { type: 'select-role'; uid: string }
  | { type: 'cancel' | 'dismiss' | 'retry-input' }
  | { type: 'retry-fetch'; account: AccountId }
  | { type: 'advance'; id: number; at: string }

export function createDemoSession(): DemoSession {
  return {
    archive: createDemoArchive(),
    view: { page: undefined, player: undefined, account: undefined },
    nextId: 1,
    prompt: undefined,
    tasks: [],
    accountSync: new Map(),
    rememberedRoles: new Map(),
    openedBySync: undefined,
    notice: undefined,
  }
}

function identify(session: DemoSession, request: SyncRequest, access: SampleAccess): DemoSession {
  return {
    ...session,
    prompt: { step: 'identify', request },
    tasks: [...session.tasks, { step: 'identify', request, access }],
  }
}

function fetchHistory(
  session: DemoSession,
  request: SyncRequest,
  role: SyncRole,
  access?: SampleAccess,
): DemoSession {
  const { archive, account } = ensureDemoAccount(
    session.archive,
    'genshin',
    role.uid,
    request.player,
  )
  const follow = session.prompt?.request.id === request.id
  const previous = session.accountSync.get(account.id)
  const current: AccountSync = {
    status: { step: 'fetch', id: request.id, source: request.source },
    lastSuccess: previous?.lastSuccess,
  }
  return {
    ...session,
    archive,
    view: follow
      ? { page: account.game, player: account.player, account: account.id }
      : session.view,
    openedBySync: follow ? request.id : session.openedBySync,
    prompt: follow ? undefined : session.prompt,
    accountSync:
      previous && previous.status.id > request.id
        ? session.accountSync
        : new Map(session.accountSync).set(account.id, current),
    rememberedRoles:
      follow && access?.identity
        ? new Map(session.rememberedRoles).set(access.identity, role.uid)
        : session.rememberedRoles,
    tasks: [
      ...session.tasks,
      { step: 'fetch', request, role, interrupt: access?.interrupt ?? false },
    ],
  }
}

function finishHistory(
  session: DemoSession,
  { request, role, interrupt }: Extract<SyncTask, { step: 'fetch' }>,
  at: string,
): DemoSession {
  const id = accountId('genshin', role.uid)
  const current = session.accountSync.get(id)
  if (!current) return session

  const merged = interrupt
    ? undefined
    : mergeDemoDraws(session.archive, id, genshinSyncDraws.get(role.uid) ?? [])
  const result: SyncStatus = merged
    ? {
        id: request.id,
        source: request.source,
        step: 'done',
        added: merged.added,
        duplicates: merged.duplicates,
      }
    : { id: request.id, source: request.source, step: 'failed', role }

  return {
    ...session,
    archive: merged?.archive ?? session.archive,
    accountSync: new Map(session.accountSync).set(id, {
      status: current.status.id === request.id ? result : current.status,
      lastSuccess: merged ? { source: request.source, at } : current.lastSuccess,
    }),
  }
}

export function reduceDemoSession(session: DemoSession, event: DemoEvent): DemoSession {
  const { prompt } = session
  switch (event.type) {
    case 'navigate':
      return {
        ...session,
        view: { ...session.view, ...event.view },
        prompt: undefined,
        openedBySync: undefined,
        notice: undefined,
      }
    case 'clear-notice':
      return { ...session, notice: undefined }
    case 'save-account': {
      const { account } = event
      const view =
        session.view.account === account.id
          ? { ...session.view, player: account.player }
          : session.view
      return {
        ...session,
        view,
        archive: {
          ...session.archive,
          accounts: session.archive.accounts.map((entry) =>
            entry.id === account.id ? account : entry,
          ),
        },
        notice: { key: 'account.saved' },
      }
    }
    case 'import': {
      const { archive, added } = applySampleImport(session.archive, event.game, event.selection)
      return { ...session, archive, notice: { key: 'import.done', count: added } }
    }
    case 'export':
      return { ...session, notice: { key: 'export.done', count: event.count } }
    case 'start': {
      const request = {
        id: session.nextId,
        source: event.source,
        player: session.view.player,
        targetUid: event.targetUid,
        changeRole: event.changeRole ?? false,
      }
      const next = { ...session, nextId: session.nextId + 1, notice: undefined }
      return event.source === 'local'
        ? identify(next, request, localAccess)
        : { ...next, prompt: { step: 'input', request } }
    }
    case 'authorize':
      if (prompt?.step !== 'input') return session
      return event.access?.roles.length
        ? identify(session, prompt.request, event.access)
        : { ...session, prompt: { step: 'blocked', request: prompt.request, reason: 'invalid' } }
    case 'select-role': {
      if (prompt?.step !== 'role') return session
      const role = prompt.access.roles.find(({ uid }) => uid === event.uid)
      return role ? fetchHistory(session, prompt.request, role, prompt.access) : session
    }
    case 'cancel':
      if (!prompt) return session
      return {
        ...session,
        prompt: { step: 'blocked', request: prompt.request, reason: 'cancelled' },
        tasks: session.tasks.filter(({ request }) => request.id !== prompt.request.id),
      }
    case 'dismiss':
      return { ...session, prompt: undefined }
    case 'retry-input': {
      if (prompt?.step !== 'blocked') return session
      const request = { ...prompt.request, id: session.nextId }
      const next = { ...session, nextId: session.nextId + 1 }
      return request.source === 'local'
        ? identify(next, request, localAccess)
        : { ...next, prompt: { step: 'input', request } }
    }
    case 'retry-fetch': {
      const status = session.accountSync.get(event.account)?.status
      if (status?.step !== 'failed') return session

      return fetchHistory(
        { ...session, nextId: session.nextId + 1, prompt: undefined, notice: undefined },
        {
          id: session.nextId,
          source: status.source,
          player: session.view.player,
          targetUid: status.role.uid,
          changeRole: false,
        },
        status.role,
      )
    }
    case 'advance': {
      const task = session.tasks.find(({ request }) => request.id === event.id)
      if (!task) return session

      const next = {
        ...session,
        tasks: session.tasks.filter(({ request }) => request.id !== event.id),
      }
      if (task.step === 'fetch') return finishHistory(next, task, event.at)

      const { access, request } = task
      const remembered = access.identity ? session.rememberedRoles.get(access.identity) : undefined
      const role = chooseSyncRole(access, request.targetUid, remembered, request.changeRole)
      if (role) return fetchHistory(next, request, role, access)

      return prompt?.request.id === request.id
        ? { ...next, prompt: { step: 'role', request, access } }
        : next
    }
  }
}
