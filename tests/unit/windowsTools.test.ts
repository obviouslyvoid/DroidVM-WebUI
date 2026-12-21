import { describe, expect, it, vi } from 'vitest'
import { createWindowsTools, type WindowsToolsGateway } from '../../src/modules/windowsTools'
import type { Task } from '../../src/modules/tasks'

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 'task-1',
    revision: '1',
    kind: 'windows_operation',
    resource: 'windows:inspect-source',
    requestId: 'req-1',
    state: 'succeeded',
    cancellable: true,
    phase: 'inspect_source',
    unit: 'items',
    completed: '1',
    total: '1',
    createdMs: '100',
    finishedMs: '200',
    resultAvailable: true,
    errorCode: null,
    ...overrides,
  }
}

describe('windowsTools model', () => {
  it('stays unsupported without a capable gateway', async () => {
    const model = createWindowsTools(undefined, () => 'req-1')
    expect(model.supported.value).toBe(false)
    expect(await model.run({ action: 'uup-updates', architecture: 'arm64' })).toBe(false)
    model.dispose()
  })

  it('inspects a Windows source image and exposes structured results', async () => {
    const completed = makeTask({
      windowsResult: {
        action: 'inspect-source',
        sourceInfo: {
          source: 'iso',
          member: 'sources/install.wim',
          compression: 'LZX',
          bytes: '4294967296',
          images: [
            {
              index: 1,
              name: 'Windows 11 Pro',
              edition: 'Professional',
              arch: 'arm64',
              language: 'en-US',
              build: '26100',
              expandedBytes: '12000000000',
            },
          ],
        },
      },
    })
    const gateway: WindowsToolsGateway = {
      supported: () => true,
      submit: vi.fn(async () => completed),
      find: vi.fn(async () => completed),
    }

    const model = createWindowsTools(gateway, () => 'req-1')
    expect(model.supported.value).toBe(true)
    const ok = await model.run({ action: 'inspect-source', sourcePath: '/sdcard/win11.iso' })
    expect(ok).toBe(true)
    expect(gateway.submit).toHaveBeenCalledTimes(1)
    expect(model.sourceInfo.value?.images[0]?.arch).toBe('arm64')
    expect(model.lastResult.value?.action).toBe('inspect-source')
    model.dispose()
  })

  it('tracks UUP catalog and offline disk inspection results', async () => {
    let call = 0
    const gateway: WindowsToolsGateway = {
      supported: () => true,
      submit: vi.fn(async (req) => {
        call += 1
        if (req.operation.action === 'uup-updates') {
          return makeTask({
            requestId: req.requestId,
            windowsResult: {
              action: 'uup-updates',
              uupCatalog: {
                total: 1,
                items: [
                  {
                    id: '9600076e-4052-45ba-9d6f-a475e5b22d74',
                    revision: 1,
                    architecture: 'arm64',
                    build: '26100.9457',
                    title: '2026-09 Security Update',
                  },
                ],
              },
            },
          })
        }
        return makeTask({
          requestId: req.requestId,
          windowsResult: {
            action: 'inspect-disk',
            diskId: 'disk-1',
            diskInspection: {
              version: '10.0.26100.9457',
              editionId: 'Professional',
              displayVersion: '24H2',
              productName: 'Windows 11 Pro',
              drivers: [
                {
                  publishedName: 'oem0.inf',
                  originalFileName: 'netkvm.inf',
                  provider: 'Red Hat, Inc.',
                  version: '100.6.101.58000',
                  inbox: false,
                },
              ],
              bcdObjects: [
                {
                  id: '{default}',
                  alias: '{default}',
                  type: 'osloader',
                  description: 'Windows 11',
                  testsigning: true,
                },
              ],
            },
          },
        })
      }),
      find: vi.fn(async () => null),
    }

    const model = createWindowsTools(gateway, () => `req-${call + 1}`)
    await model.run({ action: 'uup-updates', architecture: 'arm64', limit: 3 })
    expect(model.uupCatalog.value?.items[0]?.build).toBe('26100.9457')
    await model.run({ action: 'inspect-disk', diskId: 'disk-1' })
    expect(model.diskInspection.value?.version).toBe('10.0.26100.9457')
    expect(model.diskInspection.value?.drivers).toHaveLength(1)
    model.dispose()
  })

  it('reconciles a running operation until completion', async () => {
    const running = makeTask({
      revision: '1',
      state: 'running',
      finishedMs: null,
      resultAvailable: false,
      completed: '25',
      total: '100',
    })
    const done = makeTask({
      revision: '2',
      state: 'succeeded',
      windowsResult: {
        action: 'reset-specialize',
        diskId: 'disk-1',
        message: 'Specialize state reset',
      },
    })
    const gateway: WindowsToolsGateway = {
      supported: () => true,
      submit: vi.fn(async () => running),
      find: vi.fn(async () => done),
    }

    const model = createWindowsTools(gateway, () => 'req-async')
    await model.run({ action: 'reset-specialize', diskId: 'disk-1' })
    expect(model.pending.value).toBe(true)
    expect(model.percent.value).toBe(25)

    await model.reconcile()
    expect(model.pending.value).toBe(false)
    expect(model.lastResult.value?.message).toBe('Specialize state reset')
    model.dispose()
  })
})
