/**
 * Contorno del personaje: superelipse |x/a|^n + |y/b|^n = 1.
 * Con n≈4.5 da un cuadrado redondeado "blando" (esquinas continuas, como la referencia),
 * más agradable que un rectángulo con border-radius.
 */
export function squirclePath(w: number, h: number, n = 4.5, steps = 96): string {
  const a = w / 2;
  const b = h / 2;
  const pts: string[] = [];
  for (let i = 0; i < steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const c = Math.cos(t);
    const s = Math.sin(t);
    const x = a + a * Math.sign(c) * Math.abs(c) ** (2 / n);
    const y = b + b * Math.sign(s) * Math.abs(s) ** (2 / n);
    pts.push(`${x.toFixed(2)} ${y.toFixed(2)}`);
  }
  return `M${pts.join('L')}Z`;
}
