// Desarrollo: servidor de Vite para la interfaz + esbuild en modo watch para el proceso
// principal. Electron se reinicia solo cuando cambia el proceso principal o el preload.
import { spawn } from 'node:child_process';
import { createServer } from 'vite';
import { context } from 'esbuild';
import electronPath from 'electron';
import { electronBuildOptions } from './electron-build.mjs';

// `--demo` (npm run dev:demo): muestra la barra de demo y activa las teclas 1–8.
if (process.argv.includes('--demo')) process.env.VITE_DEMO = '1';

const server = await createServer({ configFile: 'vite.config.ts' });
await server.listen();
const url = server.resolvedUrls?.local[0];
if (!url) throw new Error('Vite no devolvió una URL local');
console.log(`[dev] interfaz en ${url}`);

let child = null;
let restarting = false;

function start() {
  child = spawn(electronPath, ['.'], {
    stdio: 'inherit',
    env: { ...process.env, VITE_DEV_SERVER_URL: url, NODE_ENV: 'development' },
  });
  child.on('exit', async (code) => {
    if (restarting) return;
    await ctx.dispose();
    await server.close();
    process.exit(code ?? 0);
  });
}

// Varias compilaciones seguidas deben dar UN solo reinicio: si ya hay uno en curso,
// el Electron nuevo arrancará con el último código de todas formas.
function restart() {
  if (!child) return start();
  if (restarting) return;
  restarting = true;
  child.once('exit', () => {
    restarting = false;
    start();
  });
  child.kill();
}

const ctx = await context({
  ...electronBuildOptions,
  plugins: [
    {
      name: 'restart-electron',
      setup(build) {
        build.onEnd((result) => {
          if (result.errors.length === 0) restart();
        });
      },
    },
  ],
});
await ctx.watch();
