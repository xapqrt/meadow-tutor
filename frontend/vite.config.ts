import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // cors: sandboxed visuals load /vendor libs. TUTOR_API lets the browser tests point a second copy at a test backend.
  // a library stylesheet (BlockNote/Mantine) has one invalid media query: skip that rule instead of failing the build
  css: { lightningcss: { errorRecovery: true } },
  build: {
    rolldownOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/sucrase')) return 'stage-compiler'
          if (id.includes('node_modules/@babel/runtime')) return 'babel-helpers'
          if (id.includes('node_modules/mathjs')) return 'math-engine'
          if (id.includes('node_modules/katex')) return 'katex-vendor'
          if (id.includes('node_modules/react-markdown') || id.includes('node_modules/remark-') || id.includes('node_modules/rehype-') || id.includes('node_modules/micromark') || id.includes('node_modules/mdast') || id.includes('node_modules/hast')) {
            return 'markdown-vendor'
          }
          if (id.includes('node_modules/react/') || id.includes('node_modules/react-dom/') || id.includes('node_modules/motion/') || id.includes('node_modules/lucide-react/')) {
            return 'react-vendor'
          }
        },
      },
    },
  },
  server: { port: 5173, cors: true, proxy: { '/api': { target: process.env.TUTOR_API ?? 'http://127.0.0.1:8787', ws: true } } },
})
