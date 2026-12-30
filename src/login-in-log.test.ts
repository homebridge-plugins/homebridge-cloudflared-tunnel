/**
 * A login in the address of the tunnel must never reach the log. cloudflared and
 * untun print the whole address, so they must not get it either.
 */
import { startTunnel } from 'untun'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { CloudflaredTunnelPlatform } from './Platform.HAP.js'

const spawn = vi.hoisted(() => vi.fn<(...args: any[]) => any>(() => ({
  on: vi.fn(),
})))

vi.mock('command-exists', () => ({
  sync: () => true,
}))
vi.mock('node:child_process', () => ({ spawn }))
vi.mock('untun', () => ({
  startTunnel: vi.fn(async () => undefined),
}))

function makePlatform(config: Record<string, unknown>) {
  const lines: string[] = []
  const keep = (...parts: unknown[]) => {
    lines.push(parts.join(' '))
  }
  const platform: any = Object.create(CloudflaredTunnelPlatform.prototype)
  platform.log = {
    info: keep,
    success: keep,
    warn: keep,
    error: keep,
    debug: keep,
  }
  platform.platformLogging = 'debug'
  platform.config = config
  platform.updateTunnelStatus = vi.fn()
  return { platform, lines }
}

describe('a login in the address of the tunnel', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('does not reach the log or cloudflared, with a token', async () => {
    const { platform, lines } = makePlatform({ url: 'http://user:hunter2@localhost:8581', domain: 'example.com', token: 'abc' })

    await platform.verifyConfig()
    await platform.existingTunnel()

    expect(lines.join('\n')).toContain('Tunnelling to: http://localhost:8581')
    expect(lines.join('\n')).not.toContain('hunter2')
    expect(spawn.mock.calls[0]![1]).toContain('http://localhost:8581')
  })

  it('does not reach the log or untun, without a token', async () => {
    const { platform, lines } = makePlatform({ url: 'https://user:p@ss@homebridge.local:8581/path' })

    await platform.verifyConfig()
    await platform.createTunnel()

    expect(startTunnel).toHaveBeenCalledWith(expect.objectContaining({ url: 'https://homebridge.local:8581/path' }))
    expect(lines.join('\n')).not.toContain('p@ss')
  })

  it.each([
    'http://localhost:8581',
    'http://localhost:8581/a@b',
    'http://localhost?mail=me@example.com',
  ])('leaves %s as it is', async (url) => {
    const { platform } = makePlatform({ url })

    await platform.verifyConfig()

    expect(platform.config.url).toBe(url)
  })
})
