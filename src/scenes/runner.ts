// Escenas: secuencias con tiempos (saludo, terminado…). Solo corre una a la vez y
// cualquiera se puede interrumpir: la nueva cancela a la anterior, y lo que el usuario
// haga (cerrar, cambiar de pestaña) también. Al cancelarse, la escena deja al personaje
// en un estado limpio con su `cleanup`.

export interface SceneContext {
  /** Espera `ms`. Devuelve false si la escena se canceló mientras tanto: hay que salir. */
  wait(ms: number): Promise<boolean>;
}

interface Running {
  cancelled: boolean;
  cleanup?: () => void;
}

let current: Running | null = null;

export function cancelScene() {
  if (!current) return;
  const scene = current;
  current = null;
  scene.cancelled = true;
  scene.cleanup?.();
}

export function runScene(body: (ctx: SceneContext) => Promise<void>, cleanup?: () => void) {
  cancelScene();
  const scene: Running = { cancelled: false, cleanup };
  current = scene;
  const ctx: SceneContext = {
    wait: (ms) => new Promise((resolve) => window.setTimeout(() => resolve(!scene.cancelled), ms)),
  };
  void body(ctx).finally(() => {
    if (current === scene) current = null;
  });
}
