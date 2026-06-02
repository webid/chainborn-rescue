import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { nodePolyfills } from 'vite-plugin-node-polyfills'

// https://vite.dev/config/
export default defineConfig({
  base: '/chainborn-rescue/',
  plugins: [
    react(),
    nodePolyfills({
      include: ['buffer', 'events', 'crypto', 'stream', 'util'],
      globals: {
        Buffer: true,
      },
    }),
  ],
})
