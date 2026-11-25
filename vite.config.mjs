import { mkdir, mkdtemp, rename, rm } from 'node:fs/promises'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import { build, defineConfig } from 'vite'
import manifest from './package.json' with { type: 'json' }

const clientExport = manifest.exports['./client']
const clientFile = basename(clientExport)
// React and the host platform modules arrive through the DSH module loader.
const external = ['react', 'react/jsx-runtime', '@deepseek-ai/dsh-client-ui-primitives']
const oxc = { jsx: { runtime: 'automatic', development: false } }
const clientBuild = {
  target: 'es2024',
  outDir: dirname(clientExport),
  emptyOutDir: false,
  sourcemap: true,
  lib: {
    entry: 'src/client/index.tsx',
    formats: ['cjs'],
    fileName: () => clientFile,
  },
  rolldownOptions: {
    external,
    output: {
      codeSplitting: false,
      banner: `window.__ModuleLoader__.load({
  id: ${JSON.stringify(manifest.name)},
  factory(require) {
    const module = { exports: {} };
    const exports = module.exports;`,
      footer: '    return module.exports;\n  },\n});',
    },
  },
}

function linkedClient() {
  let close
  return {
    name: 'dsh-linked-client',
    apply: 'serve',
    async configureServer(server) {
      const { root, mode, logger } = server.config
      const { watcher } = server
      const outDir = resolve(root, clientBuild.outDir)
      let stopped = false
      let queued = false
      let rebuilding

      async function publish() {
        await mkdir(outDir, { recursive: true })
        const staging = await mkdtemp(join(dirname(outDir), '.vite-client-'))
        try {
          await build({
            root,
            mode,
            configFile: false,
            logLevel: 'warn',
            publicDir: false,
            oxc,
            build: { ...clientBuild, outDir: staging, minify: false },
          })
          if (stopped) return
          const mapFile = `${clientFile}.map`
          await rename(join(staging, mapFile), join(outDir, mapFile))
          // DSH polls the entry metadata. Publish it after its source map is ready.
          await rename(join(staging, clientFile), join(outDir, clientFile))
          logger.info(`[dsh] updated ${clientExport}`, { timestamp: true })
        } finally {
          await rm(staging, { recursive: true, force: true })
        }
      }

      function schedule() {
        queued = true
        rebuilding ??= (async () => {
          while (queued && !stopped) {
            queued = false
            try {
              await publish()
            } catch (error) {
              logger.error(`[dsh] client build failed: ${error.message}`, { timestamp: true })
            }
          }
        })().finally(() => {
          rebuilding = undefined
        })
        return rebuilding
      }

      function onChange(event, file) {
        if (event !== 'add' && event !== 'change' && event !== 'unlink') return
        const source = relative(root, file).split(sep).join('/')
        if (
          source.startsWith('src/client/') ||
          source === 'src/preferences.ts' ||
          source.startsWith('locale/')
        ) {
          void schedule()
        }
      }

      watcher.on('all', onChange)
      close = async () => {
        stopped = true
        watcher.off('all', onChange)
        await rebuilding
      }
      await schedule()
    },
    async closeBundle() {
      await close?.()
    },
  }
}

export default defineConfig({
  appType: 'custom',
  publicDir: false,
  oxc,
  server: { host: '127.0.0.1', hmr: false },
  optimizeDeps: { noDiscovery: true },
  plugins: [linkedClient()],
  build: clientBuild,
})
