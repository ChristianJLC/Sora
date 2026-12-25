import { build as viteBuild } from 'vite';
import { build as esbuild } from 'esbuild';
import { electronBuildOptions } from './electron-build.mjs';

await viteBuild({ configFile: 'vite.config.ts' });
await esbuild({ ...electronBuildOptions, minify: true, sourcemap: false });
console.log('[build] listo: dist/ y dist-electron/');
