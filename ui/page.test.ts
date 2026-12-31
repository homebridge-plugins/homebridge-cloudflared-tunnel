import { openPage } from '@bwp91/plugin-ui-kit/testing'
import { afterEach, describe, expect, it } from 'vitest'

import ui from './main.js'
import sample from './sample.js'

afterEach(() => {
  document.body.innerHTML = ''
})

function open(data = {}) {
  return openPage(ui, {
    ...sample,
    ...data,
  }, 'CloudflaredTunnel')
}

describe('the settings page', () => {
  it('keeps all settings as they were when a user looks around and saves', async () => {
    const { click, host } = await open()
    for (const { label } of [...ui.tabs, ui.tabs[0]]) {
      await click(label)
    }
    expect(host.save()).toEqual([
      { platform: 'CloudflaredTunnel', ...sample.config },
    ])
  })

  it('gives a new user the first settings', async () => {
    const { click, host } = await open({ config: undefined })
    await click('Continue →')
    expect(host.save()).toEqual([
      {
        platform: 'CloudflaredTunnel',
        ...{ name: 'CloudflaredTunnel' },
      },
    ])
  })

  it('shows the details of a device', async () => {
    const { click, text } = await open()
    await click('My Devices')
    expect(text()).toContain('Serial Numberhome.example.com')
    expect(text()).toContain('ModelTunnel')
    expect(text()).toContain('Firmware Version2.1.10')
  })
})
