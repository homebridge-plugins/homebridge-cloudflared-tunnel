import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import registerPlatform from './index.js'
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

/**
 * Homebridge looks for these methods on the class it is given. That is the proxy,
 * which did not have them - so at every start Homebridge took the saved sensor for
 * one without a plugin, and removed it with its room, name and automations.
 */
describe('sensors that homebridge restores from its cache', () => {
  async function restart(enableMatter: boolean) {
    const { api, launch } = makeApi({
      register: async () => {},
      state: () => ({ occupancy: {} }),
    })
    api.isMatterAvailable = () => true
    api.isMatterEnabled = () => true
    let Platform: any
    api.registerPlatform = (_plugin: string, _name: string, ctor: unknown) => {
      Platform = ctor
    }
    registerPlatform(api)
    const platform = new Platform(makeLog(), { ...config, enableMatter }, api)
    return { api, launch, platform }
  }

  it.each([
    ['homekit', false],
    ['matter', true],
  ])('reach the platform in %s mode', async (_name, enableMatter) => {
    const { platform } = await restart(enableMatter)

    // how Homebridge tells a platform that keeps cached accessories
    expect('configureAccessory' in platform).toBe(true)
    expect('configureMatterAccessory' in platform).toBe(true)
  })

  it('uses the restored homekit sensor, instead of a new one', async () => {
    const { api, launch, platform } = await restart(false)
    platform.configureAccessory(new FakeAccessory('Cloudflared Tunnel Status', UUID))
    await launch()

    expect(api.registerPlatformAccessories).not.toHaveBeenCalled()
    expect(api.unregisterPlatformAccessories).not.toHaveBeenCalled()
  })

  it('keeps the restored matter sensor, and registers it again', async () => {
    const { api, launch, platform } = await restart(true)
    platform.configureMatterAccessory({ UUID, displayName: 'Cloudflared Tunnel Status' })
    await launch()

    expect(api.matter.unregisterPlatformAccessories).not.toHaveBeenCalled()
    expect(api.matter.registerPlatformAccessories).toHaveBeenCalledTimes(1)
  })

  it('removes the restored matter sensor when matter is turned off in the plugin', async () => {
    const { api, launch, platform } = await restart(false)
    platform.configureMatterAccessory({ UUID, displayName: 'Cloudflared Tunnel Status' })
    await launch()

    expect(api.matter.unregisterPlatformAccessories).toHaveBeenCalledTimes(1)
    expect(api.registerPlatformAccessories).toHaveBeenCalledTimes(1)
  })
})
