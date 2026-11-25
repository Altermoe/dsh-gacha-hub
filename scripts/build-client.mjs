import { build } from 'esbuild'
import { clientBuildOptions } from './client-build.mjs'

await build(clientBuildOptions)
