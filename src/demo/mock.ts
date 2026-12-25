// Datos de prueba de la primera versión (sin IA real).
import type { TaskInput } from '../api';

export const mockTask: TaskInput = {
  name: 'Publicar la web',
  source: 'Terminal',
  steps: [
    'Instalar · npm ci',
    'Ejecutar · npm test',
    'Compilar · npm run build',
    'Ejecutar · git push origin main',
  ],
};

export const mockPermissionCommand = 'git push origin main';

/** Escenas E y F. */
export const mockFileName = 'presupuesto.pdf';
export const mockChatQuestion = '¿Cuál es el total del presupuesto?';
