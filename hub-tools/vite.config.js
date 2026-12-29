// The normal dev server without live reload, so a file saved elsewhere cannot interrupt a test:
//   npx vite --config hub-tools/vite.config.js --port 5180 --strictPort
import { mergeConfig } from 'vite'
import base from '../vite.config.js'
export default mergeConfig(base, { server: { hmr: false }, cacheDir: 'node_modules/.vite-hub' })
