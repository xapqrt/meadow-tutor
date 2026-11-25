import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // cors: sandboxed visuals load /vendor libs. TUTOR_API lets the browser tests point a second copy at a test backend.
  // a library stylesheet (BlockNote/Mantine) has one invalid media query: skip that rule instead of failing the build
  css: { lightningcss: { errorRecovery: true } },
  server: { port: 5173, cors: true, proxy: { '/api': process.env.TUTOR_API ?? 'http://127.0.0.1:8787' } },
})
