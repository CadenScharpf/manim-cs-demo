import tailwind from '@tailwindcss/vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import react from '@vitejs/plugin-react'
import { nitro } from 'nitro/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  server: { host: '0.0.0.0', port: 3000, strictPort: true, allowedHosts: ['gateway'] },
  plugins: [tailwind(), tanstackStart(), react(), nitro({ preset: 'node-server' })],
})
