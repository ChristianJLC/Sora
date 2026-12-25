// Claude quiere ver la pantalla: la isla se abre sola con "¿Permitir ver la pantalla?" y la
// respuesta vuelve al proceso principal, que solo hace la captura si dijiste que sí.
import { sora, withdrawPermission, type PermissionRequest } from './api';
import { bridge } from './bridge';

export function startScreen() {
  const open = new Map<number, PermissionRequest>();
  const offAsk = bridge.onScreenAsk((id) => {
    const request: PermissionRequest = { kind: 'screen', command: 'Ver la pantalla' };
    open.set(id, request);
    void sora.requestPermission(request).then((decision) => {
      if (!open.delete(id)) return; // ya retirada: el proceso principal no espera respuesta
      bridge.answerScreen(id, decision === 'allow');
    });
  });
  const offCancel = bridge.onScreenCancel((id) => {
    const request = open.get(id);
    open.delete(id);
    if (request) withdrawPermission(request);
  });
  return () => {
    offAsk();
    offCancel();
  };
}
