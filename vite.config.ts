import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/** CSP estricta solo en producción (en desarrollo Vite necesita estilos y scripts en línea). */
function csp(): Plugin {
  return {
    name: 'isla-csp',
    apply: 'build',
    transformIndexHtml(html) {
      const policy = [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self' 'unsafe-inline'",
        "font-src 'self' data:",
        "img-src 'self' data:",
        "connect-src 'self'",
      ].join('; ');
      return html.replace(
        '<head>',
        `<head>\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`,
      );
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), csp()],
  server: { port: 5173, strictPort: false },
  // Sin archivos incrustados: la CSP no deja ejecutar el módulo del micrófono como "data:".
  build: { outDir: 'dist', emptyOutDir: true, assetsInlineLimit: 0 },
});
