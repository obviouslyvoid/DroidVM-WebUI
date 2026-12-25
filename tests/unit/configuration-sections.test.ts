import { expect, it } from 'vitest'
import { configurationSections } from '../../src/modules/configuration/model/sections'
import type { ConfigObject } from '../../src/modules/configuration/model/document'
import type { NetworkResource } from '../../src/modules/resources'

const titles = (label: 'configStorage' | 'configNetwork', row: ConfigObject) =>
  configurationSections({ label, fields: [] }, row, [
    { id: 'net-1', name: 'br-wifi', uplinkMode: 'l2' } as NetworkResource,
  ])
    .filter((section) => section.slot)
    .map((section) => section.identity)

it('names the disks and networks of a VM', () => {
  const row: ConfigObject = {
    disks: [{ path: '/data/vm/debian.qcow2' }, {}],
    networks: [{ network_id: 'net-1' }, { network_id: 'deleted' }],
  }
  expect(titles('configStorage', row)).toEqual(['1 · debian.qcow2', '2'])
  expect(titles('configNetwork', row)).toEqual(['1 · br-wifi', '2'])
})
