/** A procedurally drawn landscape so the workspace isn't empty on first load. */
export function makeSample(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 2400;
  c.height = 1700;
  const g = c.getContext('2d')!;
  const sky = g.createLinearGradient(0, 0, 0, c.height);
  sky.addColorStop(0, '#1d2b5a');
  sky.addColorStop(0.55, '#e86f5a');
  sky.addColorStop(1, '#f6c27a');
  g.fillStyle = sky;
  g.fillRect(0, 0, c.width, c.height);

  const sun = g.createRadialGradient(1560, 940, 40, 1560, 940, 420);
  sun.addColorStop(0, 'rgba(255,236,180,1)');
  sun.addColorStop(0.45, 'rgba(255,214,150,.9)');
  sun.addColorStop(1, 'rgba(255,200,140,0)');
  g.fillStyle = sun;
  g.fillRect(0, 0, c.width, c.height);

  const ridges: [string, number, number][] = [['#7a3b5e', 1080, 0.0011], ['#4b2747', 1230, 0.0017], ['#2a1830', 1400, 0.0026]];
  ridges.forEach(([col, base, f], i) => {
    g.fillStyle = col;
    g.beginPath();
    g.moveTo(0, c.height);
    for (let x = 0; x <= c.width; x += 8) {
      g.lineTo(x, base - Math.sin(x * f * 3 + i) * 120 - Math.sin(x * f * 7 + i * 2) * 50 - Math.sin(x * f * 19 + i) * 14);
    }
    g.lineTo(c.width, c.height);
    g.fill();
  });
  return c;
}
