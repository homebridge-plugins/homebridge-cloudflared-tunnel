import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { CloudflaredTunnelMatterPlatform } from './Platform.Matter.js'

const tunnelStart = vi.hoisted(() => vi.fn())

vi.mock('untun', () => ({
  startTunnel: vi.fn(),
}))
vi.mock('./cloudflared-tunnel.js', () => ({
  CloudflaredTunnel: class {
    onChange = vi.fn()
    onError = vi.fn()
    start = tunnelStart
    stop = vi.fn()
  },
}))

const UUID = 'uuid-cloudflared-tunnel-status'

class FakeAccessory {
  services = new Map<unknown, any>()
  constructor(public displayName: string, public UUID: string) {}
  getService(type: unknown) {
    if (type === 'AccessoryInformation' && !this.services.has(type)) {
      this.addService(type)
    }
    return this.services.get(type)
  }

  addService(type: unknown) {
    const values: Record<string, unknown> = {}
    const service: any = { values }
    service.setCharacteristic = service.updateCharacteristic = (name: string, value: unknown) => {
      values[name] = value
      return service
    }
    this.services.set(type, service)
    return service
  }
}

function makeApi(matter: { register: () => Promise<void>, state?: () => unknown }) {
  const listeners: Record<string, Array<() => unknown>> = {}
  const api: any = {
    hap: {
      Characteristic: {
        Manufacturer: 'Manufacturer',
        Model: 'Model',
        Name: 'Name',
        OccupancyDetected: Object.assign(() => {}, {
          OCCUPANCY_DETECTED: 1,
          OCCUPANCY_NOT_DETECTED: 0,
          toString: () => 'OccupancyDetected',
        }),
        SerialNumber: 'SerialNumber',
      },
      Service: { AccessoryInformation: 'AccessoryInformation', OccupancySensor: 'OccupancySensor' },
      uuid: {
        generate: (key: string) => `uuid-${key}`,
      },
    },
    matter: {
      clusterNames: { OccupancySensing: 'occupancySensing' },
      deviceTypes: { MotionSensor: {} },
      getAccessoryState: vi.fn(async () => matter.state?.()),
      registerPlatformAccessories: vi.fn(matter.register),
      unregisterPlatformAccessories: vi.fn(async () => {}),
      updateAccessoryState: vi.fn(async () => {}),
    },
    on: (name: string, callback: () => unknown) => {
      (listeners[name] ??= []).push(callback)
    },
    platformAccessory: FakeAccessory,
    registerPlatformAccessories: vi.fn(),
    unregisterPlatformAccessories: vi.fn(),
  }
  const launch = async () => {
    const launched = Promise.all(listeners.didFinishLaunching.map(listener => listener()))
    await vi.advanceTimersByTimeAsync(6000)
    await launched
  }
  return { api, launch }
}

function makeLog(): any {
  return {
    debug: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    success: vi.fn(),
    warn: vi.fn(),
  }
}

const config: any = {
  platform: 'CloudflaredTunnel',
  domain: 'home.example.com',
  token: 'test',
  url: 'http://localhost:8581',
}

beforeEach(() => {
  vi.useFakeTimers()
  tunnelStart.mockClear()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('the matter platform with a homekit sensor from before', () => {
  async function start(matter: Parameters<typeof makeApi>[0]) {
    const { api, launch } = makeApi(matter)
    const log = makeLog()
    const platform: any = new CloudflaredTunnelMatterPlatform(log, config, api)
    const accessory = new FakeAccessory('Cloudflared Tunnel Status', UUID)
    platform.configureAccessory(accessory)
    await launch()
    await platform.updateTunnelStatus(true, 'connected')
    return { accessory, api, log }
  }

  it('removes it once the matter sensor is there', async () => {
    const { api, log } = await start({
      register: async () => {},
      state: () => ({ occupancy: {} }),
    })

    expect(api.unregisterPlatformAccessories).toHaveBeenCalledTimes(1)
    expect(api.matter.updateAccessoryState).toHaveBeenCalledWith(UUID, 'occupancySensing', {
      occupancy: { occupied: true },
    })
    expect(log.warn).not.toHaveBeenCalled()
    expect(tunnelStart).toHaveBeenCalledTimes(1)
  })

  it.each([
    [
      'the matter server did not start',
      {
        register: async () => {
          throw new Error('failed to start')
        },
      },
    ],
    [
      'homebridge drops the matter sensor',
      {
        register: async () => {},
      },
    ],
  ])('keeps it working, and starts the tunnel, when %s', async (_name, matter) => {
    const { accessory, api, log } = await start(matter)

    expect(api.unregisterPlatformAccessories).not.toHaveBeenCalled()
    expect(accessory.getService('OccupancySensor').values.OccupancyDetected).toBe(1)
    expect(log.warn).toHaveBeenCalledTimes(1)
    expect(log.error).not.toHaveBeenCalled()
    expect(tunnelStart).toHaveBeenCalledTimes(1)
  })
})
