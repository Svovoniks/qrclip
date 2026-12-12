import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  envDir: false,
  build: {
    target: 'es2020',
    assetsInlineLimit: 80 * 1024,
    modulePreload: false,
  },
})
