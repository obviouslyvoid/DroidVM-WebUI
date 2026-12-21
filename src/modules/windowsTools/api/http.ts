import type { components } from '../../../generated/api'
import { compileContract } from '../../../shared/api/contract'
import { ApiError } from '../../../shared/api/errors'
import type { HttpClient } from '../../../shared/api/httpClient'
import { checkTask, type OperationGateway } from '../../tasks'

export type WindowsOperationRequest = Omit<
  components['schemas']['WindowsOperationRequest'],
  'context'
>
export type WindowsOperation = WindowsOperationRequest['operation']
export type WindowsOperationResult = components['schemas']['WindowsOperationResult']
export type WindowsSourceInfo = components['schemas']['WindowsSourceInfo']
export type WindowsUupCatalog = components['schemas']['WindowsUupCatalog']
export type WindowsUupVariants = components['schemas']['WindowsUupVariants']
export type WindowsDiskInspection = components['schemas']['WindowsDiskInspection']

export type WindowsToolsGateway = OperationGateway<WindowsOperationRequest>

interface Access {
  context: components['schemas']['ServerContext']
  capabilities: readonly string[]
  administrator: boolean
  manageTasks: boolean
  csrfToken: string
}

const requestValid =
  compileContract<components['schemas']['WindowsOperationRequest']>('WindowsOperationRequest')
const responseValid = compileContract<components['schemas']['TaskResponse']>('TaskResponse')
const lookupValid = compileContract<components['schemas']['VmOperationLookup']>('VmOperationLookup')
const path = '/api/v1/windows-operations'

export function createWindowsToolsGateway(
  client: HttpClient,
  access: () => Access | null,
): WindowsToolsGateway {
  const supported = () =>
    !!access()?.administrator &&
    !!access()?.manageTasks &&
    !!access()?.capabilities.includes('windows.tools.v1')

  function requireAccess() {
    const current = access()
    if (!current) throw new ApiError('unauthenticated', 'Session required')
    if (!supported()) throw new ApiError('unsupported', 'Windows offline tools unavailable')
    return current
  }

  function verifyContext(value: components['schemas']['ServerContext'], current: Access) {
    if (
      value.daemonEpoch !== current.context.daemonEpoch ||
      value.sessionId !== current.context.sessionId
    )
      throw new ApiError('context-changed', 'Windows tools session changed')
  }

  function verifyTask(
    value: components['schemas']['VmOperationLookup'],
    current: Access,
    request: WindowsOperationRequest,
  ) {
    verifyContext(value.context, current)
    const task = value.task
    if (!task) return null
    checkTask(task)
    if (task.kind !== 'windows_operation' || task.requestId !== request.requestId)
      throw new ApiError('invalid-response', 'Unexpected Windows operation task')
    if (task.state === 'succeeded' && !task.windowsResult)
      throw new ApiError('invalid-response', 'Missing Windows operation result')
    return task
  }

  return {
    supported,
    async submit(request, signal) {
      const current = requireAccess()
      const body = { ...request, context: current.context }
      if (!requestValid(body)) throw new ApiError('conflict', 'Invalid Windows operation request')
      const value = await client.postJson(path, body, signal, {
        csrf: current.csrfToken,
        status: 202,
      })
      if (!responseValid(value))
        throw new ApiError('invalid-response', 'Invalid Windows operation task')
      const task = verifyTask(value, current, request)
      if (!task) throw new ApiError('invalid-response', 'Missing Windows operation task')
      return task
    },
    async find(request, signal) {
      const current = requireAccess()
      const value = await client.getJson(`${path}/${encodeURIComponent(request.requestId)}`, signal)
      if (!lookupValid(value))
        throw new ApiError('invalid-response', 'Invalid Windows operation lookup')
      return verifyTask(value, current, request)
    },
  }
}
