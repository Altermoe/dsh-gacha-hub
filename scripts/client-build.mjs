import { fileURLToPath } from 'node:url'
import manifest from '../package.json' with { type: 'json' }

/** Shared esbuild options for the DSH ModuleLoader client bundle. */
export const clientBuildOptions = {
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
}
