// Opciones de esbuild compartidas para el proceso principal y el preload.
export const electronBuildOptions = {
  entryPoints: {
    main: 'electron/main.ts',
    preload: 'electron/preload.ts',
    // Proceso aparte que escucha el micrófono ("Oye Sora" + voz a texto).
    'voice-worker': 'electron/voice/worker.ts',
  },
  outdir: 'dist-electron',
  outExtension: { '.js': '.cjs' },
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  // Traen binarios nativos (o los cargan): se usan desde node_modules, no se empaquetan.
  external: ['electron', 'koffi', 'onnxruntime-node', '@huggingface/transformers', 'sharp'],
  sourcemap: true,
  logLevel: 'warning',
};
