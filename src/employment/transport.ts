import { type EmploymentState, type Command, project } from '../../shared/employment/model'
import { execute, DomainError } from '../../shared/employment/engine'
import { demoState } from '../../shared/employment/seed'
const DEMO_KEY = 'sakshi-v4-practice-v1'
export type Session = { actor: string; token: string }
export interface EmploymentTransport {
  read(actor: string): Promise<EmploymentState>
  command(actor: string, cmd: Command): Promise<EmploymentState>
}
const loadDemo = (): EmploymentState => {
  const v = localStorage.getItem(DEMO_KEY)
  if (v)
    try {
      return JSON.parse(v)
    } catch {}
  const s = demoState()
  localStorage.setItem(DEMO_KEY, JSON.stringify(s))
  return s
}
export class PracticeTransport implements EmploymentTransport {
  async read(actor: string) {
    return project(loadDemo(), actor)
  }
  async command(actor: string, cmd: Command) {
    const work = () => {
      const after = execute(loadDemo(), actor, cmd)
      localStorage.setItem(DEMO_KEY, JSON.stringify(after))
      return project(after, actor)
    }
    return navigator.locks ? navigator.locks.request(DEMO_KEY, work) : work()
  }
  people() {
    return loadDemo().people
  }
}
export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message)
  }
}
export async function api<T>(route: string, token?: string, body?: unknown): Promise<T> {
  let r: Response
  try {
    r = await fetch('/api/employment/' + route, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(8000),
    })
  } catch {
    throw new ApiError('NETWORK', 'Offline or server unavailable.')
  }
  if (!r.ok) {
    let b
    try {
      b = await r.json()
    } catch {}
    throw new ApiError(b?.code || 'SERVER', b?.error || 'Shared backend unavailable.')
  }
  try {
    return await r.json()
  } catch {
    throw new ApiError('SERVER', 'Shared backend unavailable.')
  }
}
export class SharedTransport implements EmploymentTransport {
  constructor(private readonly session: Session) {}
  async read() {
    return api<EmploymentState>('state', this.session.token)
  }
  async command(_actor: string, cmd: Command) {
    return api<EmploymentState>('command', this.session.token, cmd)
  }
}
export const makeCommand = (type: string, data: Record<string, unknown>): Command => ({
  id: crypto.randomUUID(),
  type,
  data,
})
export const userError = (e: unknown) =>
  e instanceof DomainError || e instanceof ApiError
    ? e.message
    : 'Could not complete the operation. Please retry.'
