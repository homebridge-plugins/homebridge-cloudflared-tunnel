import { basicFields, definePluginUi, devicesTab, settingsTab, supportTab } from '@bwp91/plugin-ui-kit'

import logo from '../branding/Homebridge_x_CloudflaredTunnel.svg'

export default definePluginUi({
  name: 'homebridge-cloudflared-tunnel',
  logo: { src: logo, width: '60%' },
  firstConfig: { name: 'CloudflaredTunnel' },
  tabs: [
    settingsTab(),
    devicesTab({ fields: basicFields }),
    supportTab(),
  ],
})
