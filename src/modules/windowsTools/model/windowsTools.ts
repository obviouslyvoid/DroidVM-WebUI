import { computed, inject, readonly, shallowRef, type InjectionKey } from 'vue'
import { requestId } from '../../../shared/api/requestId'
import { createOperations, taskPercent } from '../../tasks'
import type {
  WindowsDiskInspection,
  WindowsOperation,
  WindowsOperationResult,
  WindowsSourceInfo,
  WindowsToolsGateway,
  WindowsUupCatalog,
  WindowsUupVariants,
} from '../api/http'

const OPERATION_KEY = 'windows-tools'

export function createWindowsTools(gateway?: WindowsToolsGateway, newId = requestId) {
  const sourceInfo = shallowRef<WindowsSourceInfo | null>(null)
  const uupCatalog = shallowRef<WindowsUupCatalog | null>(null)
  const uupVariants = shallowRef<WindowsUupVariants | null>(null)
  const diskInspection = shallowRef<WindowsDiskInspection | null>(null)
  const lastResult = shallowRef<WindowsOperationResult | null>(null)

  const operations = createOperations(gateway, async () => {
    const task = operations.entries.value[OPERATION_KEY]?.task
    const result = task?.windowsResult ?? null
    if (result) {
      lastResult.value = result
      if (result.sourceInfo) sourceInfo.value = result.sourceInfo
      if (result.uupCatalog) uupCatalog.value = result.uupCatalog
      if (result.uupVariants) uupVariants.value = result.uupVariants
      if (result.diskInspection) diskInspection.value = result.diskInspection
    }
    return true
  })

  let timer: ReturnType<typeof setInterval> | undefined
  let active = false
  let ticking = false

  const supported = computed(() => operations.supported.value)
  const entry = computed(() => operations.entries.value[OPERATION_KEY] ?? null)
  const pending = computed(() => !!entry.value && entry.value.state !== 'done')
  const problem = computed(() => entry.value?.problem ?? null)
  const percent = computed(() => {
    const task = entry.value?.task
    return task ? taskPercent(task) : null
  })

  async function tick() {
    if (
      !active ||
      ticking ||
      !pending.value ||
      (typeof document !== 'undefined' && document.hidden)
    )
      return
    ticking = true
    try {
      await operations.reconcile()
    } finally {
      ticking = false
    }
  }

  function visibility() {
    if (document.hidden) operations.pause()
    else void tick()
  }

  function activate() {
    if (active) return
    active = true
    timer = setInterval(() => {
      void tick()
    }, 1000)
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', visibility)
    void tick()
  }

  function deactivate() {
    active = false
    if (timer) clearInterval(timer)
    timer = undefined
    if (typeof document !== 'undefined')
      document.removeEventListener('visibilitychange', visibility)
  }

  async function run(operation: WindowsOperation) {
    if (!supported.value || pending.value) return false
    await operations.submit(OPERATION_KEY, {
      requestId: newId(),
      operation,
    })
    return true
  }

  function reset() {
    operations.reset()
    sourceInfo.value = null
    uupCatalog.value = null
    uupVariants.value = null
    diskInspection.value = null
    lastResult.value = null
  }

  function dispose() {
    deactivate()
    operations.dispose()
  }

  return {
    supported,
    entry,
    pending,
    checking: operations.checking,
    problem,
    percent,
    sourceInfo: readonly(sourceInfo),
    uupCatalog: readonly(uupCatalog),
    uupVariants: readonly(uupVariants),
    diskInspection: readonly(diskInspection),
    lastResult: readonly(lastResult),
    run,
    reconcile: operations.reconcile,
    activate,
    deactivate,
    pause: operations.pause,
    bind: operations.bind,
    reset,
    dispose,
  }
}

export type WindowsToolsModel = ReturnType<typeof createWindowsTools>
export const windowsToolsKey: InjectionKey<WindowsToolsModel> = Symbol('windowsTools')

export function useWindowsTools() {
  const model = inject(windowsToolsKey)
  if (!model) throw new Error('WindowsTools model is not provided')
  return model
}
