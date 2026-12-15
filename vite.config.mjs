import { mkdir, mkdtemp, rename, rm } from 'node:fs/promises'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import UnoCSS from 'unocss/vite'
import { build, defineConfig } from 'vite'
import manifest from './package.json' with { type: 'json' }

const clientExport = manifest.exports['./client']
const clientFile = basename(clientExport)
// React and its DOM runtime arrive through the DSH module loader (both are in
// the shell's frozen platform table); every other dependency, Radix primitives
// included, is bundled into the plugin's own Client artifact.
const external = ['react', 'react/jsx-runtime', 'react-dom', 'react-dom/client']
const oxc = { jsx: { runtime: 'automatic', development: false } }
const unoConfigFile = fileURLToPath(new URL('./uno.config.ts', import.meta.url))
// A fresh preset instance per build keeps plugin state out of the linked-dev
// rebuild that the dev server triggers on every source change.
const unocss = () => UnoCSS({ configFile: unoConfigFile })
// Radix ships ESM modules with a `"use client"` directive. The directive is
// meaningless inside the single DSH factory and Rolldown would report it for
// every bundled primitive; drop exactly those known-benign warnings.
const quietDirectives = () => ({
  name: 'dsh-quiet-module-directives',
  onLog(_level, log) {
    if (log.code === 'MODULE_LEVEL_DIRECTIVE' && log.id?.includes('node_modules')) return false
  },
})
const clientBuild = {
  target: 'es2024',
  // Keep light-dark() native. The host supplies color-scheme outside this bundle,
  // so the minifier cannot generate a working local fallback for that property.
  cssTarget: ['chrome123', 'firefox120', 'safari17.5'],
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
            plugins: [unocss(), quietDirectives()],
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
          source === 'uno.config.ts' ||
          source.startsWith('assets/banners/') ||
          source.startsWith('assets/game-icons/') ||
          source.startsWith('assets/draw-items/') ||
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
  server: {
    host: '127.0.0.1',
    hmr: false,
    fs: {
      // Vite replaces its default list when deny is set.
      deny: [
        '.env',
        '.env.*',
        '*.{crt,pem,key,p12,pfx,cer,der}',
        '.npmrc',
        '.yarnrc.yml',
        '**/.git/**',
        '**/login/private/**',
      ],
    },
  },
  optimizeDeps: { noDiscovery: true },
  plugins: [unocss(), quietDirectives(), linkedClient()],
  build: clientBuild,
})
