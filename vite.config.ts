import { defineConfig } from 'vite'

export default defineConfig({
  build: {
    outDir: 'docs',
    emptyOutDir: false,
    sourcemap: false,
    assetsInlineLimit: 4096,
  },
})
