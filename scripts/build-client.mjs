import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import manifest from '../package.json' with { type: 'json' }

await build({
  absWorkingDir: fileURLToPath(new URL('..', import.meta.url)),
  entryPoints: ['src/client/index.tsx'],
  outfile: manifest.exports['./client'],
  bundle: true,
  platform: 'browser',
  target: 'es2024',
  format: 'cjs',
  external: ['react'],
  loader: { '.css': 'text' },
  sourcemap: true,
  banner: {
    js: `window.__ModuleLoader__.load({
  id: ${JSON.stringify(manifest.name)},
  factory(require) {
    const module = { exports: {} };`,
  },
  footer: { js: '    return module.exports;\n  },\n});' },
})
