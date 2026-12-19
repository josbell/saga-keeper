import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'path'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  // The Skald API sends no CORS headers, so in dev the browser calls it same-origin
  // through this proxy. Only set up when the Skald API narrator is opted into.
  const skaldApiTarget = env.SKALD_API_PROXY_TARGET || 'http://127.0.0.1:8000'

  return {
    plugins: [react()],
    resolve: {
      alias: {
        '@': resolve(import.meta.dirname, './src'),
      },
    },
    ...(env.VITE_NARRATOR === 'skald-api' && {
      server: {
        proxy: {
          '/skald-api': {
            target: skaldApiTarget,
            changeOrigin: true,
            rewrite: (path: string) => path.replace(/^\/skald-api/, ''),
          },
        },
      },
    }),
  }
})
