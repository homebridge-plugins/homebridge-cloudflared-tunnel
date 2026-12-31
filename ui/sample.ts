import type { Sample } from '@bwp91/plugin-ui-kit/testing'

/** Made-up data for the tests and for `npm run ui:preview`. */
export default {
  config: {
    name: 'CloudflaredTunnel',
    tunnels: [
      { url: 'http://localhost:8581', hostname: 'home.example.com' },
    ],
  },
  accessories: [
    {
      UUID: '1',
      displayName: 'Tunnel',
      context: { serialNumber: 'home.example.com', model: 'Tunnel', firmwareRevision: '2.1.10' },
    },
  ],
} satisfies Sample
