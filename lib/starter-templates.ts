export interface StarterTemplate {
  id: string;
  name: string;
  defaultWidthMm: number;
  generateDataUrl: () => string;
}

function drawButterfly(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);

  const cx = w / 2;
  const cy = h / 2 + 10;

  // Soft wing gradients
  const drawWingPair = (sign: number) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(sign, 1);

    // Upper wing
    const gradTop = ctx.createRadialGradient(90, -70, 20, 120, -60, 230);
    gradTop.addColorStop(0, '#F5C451');
    gradTop.addColorStop(0.45, '#DF5D7D');
    gradTop.addColorStop(0.85, '#4A317A');
    gradTop.addColorStop(1, '#23193B');

    ctx.beginPath();
    ctx.moveTo(10, -20);
    ctx.bezierCurveTo(90, -195, 290, -210, 305, -75);
    ctx.bezierCurveTo(315, 10, 175, 40, 14, 14);
    ctx.closePath();
    ctx.fillStyle = gradTop;
    ctx.fill();
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#1E1B24';
    ctx.stroke();

    // Lower wing
    const gradBot = ctx.createRadialGradient(85, 95, 15, 90, 105, 190);
    gradBot.addColorStop(0, '#5AD1D1');
    gradBot.addColorStop(0.5, '#3E72BD');
    gradBot.addColorStop(1, '#1F2A56');

    ctx.beginPath();
    ctx.moveTo(12, 16);
    ctx.bezierCurveTo(185, 35, 235, 130, 155, 210);
    ctx.bezierCurveTo(95, 265, 25, 180, 10, 55);
    ctx.closePath();
    ctx.fillStyle = gradBot;
    ctx.fill();
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#1E1B24';
    ctx.stroke();

    // Accent spots
    ctx.fillStyle = '#F7E7C4';
    ctx.beginPath();
    ctx.arc(215, -95, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(135, 140, 16, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  };

  drawWingPair(1);
  drawWingPair(-1);

  // Body
  ctx.fillStyle = '#231D2B';
  ctx.beginPath();
  ctx.ellipse(cx, cy + 12, 16, 98, 0, 0, Math.PI * 2);
  ctx.fill();

  // Antennae
  ctx.strokeStyle = '#231D2B';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 5, cy - 82);
  ctx.quadraticCurveTo(cx - 35, cy - 155, cx - 68, cy - 165);
  ctx.moveTo(cx + 5, cy - 82);
  ctx.quadraticCurveTo(cx + 35, cy - 155, cx + 68, cy - 165);
  ctx.stroke();
}

function drawLotus(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);

  const cx = w / 2;
  const cy = h * 0.62;

  const drawPetal = (angle: number, len: number, wid: number, c1: string, c2: string) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    const g = ctx.createLinearGradient(0, 0, 0, -len);
    g.addColorStop(0, c1);
    g.addColorStop(1, c2);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-wid, -len * 0.35, -wid * 0.8, -len * 0.8, 0, -len);
    ctx.bezierCurveTo(wid * 0.8, -len * 0.8, wid, -len * 0.35, 0, 0);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#732944';
    ctx.stroke();
    ctx.restore();
  };

  drawPetal(-0.92, 230, 72, '#8F2D56', '#F2A6B8');
  drawPetal(0.92, 230, 72, '#8F2D56', '#F2A6B8');
  drawPetal(-0.48, 280, 82, '#A93664', '#F8C4D0');
  drawPetal(0.48, 280, 82, '#A93664', '#F8C4D0');
  drawPetal(0, 315, 92, '#BA4372', '#FDE2E7');

  // Gold center base
  const cg = ctx.createRadialGradient(cx, cy - 15, 5, cx, cy, 75);
  cg.addColorStop(0, '#F7E08E');
  cg.addColorStop(1, '#D39B38');
  ctx.fillStyle = cg;
  ctx.beginPath();
  ctx.ellipse(cx, cy + 8, 72, 26, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawHeart(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);

  const cx = w / 2;
  const cy = h * 0.45;
  const s = 230;

  const g = ctx.createRadialGradient(cx - 55, cy - 55, 25, cx, cy + 30, 320);
  g.addColorStop(0, '#F57A93');
  g.addColorStop(0.55, '#C42341');
  g.addColorStop(1, '#681124');

  ctx.beginPath();
  ctx.moveTo(cx, cy + s * 0.95);
  ctx.bezierCurveTo(cx - s * 1.45, cy + s * 0.15, cx - s * 1.15, cy - s * 0.95, cx, cy - s * 0.35);
  ctx.bezierCurveTo(cx + s * 1.15, cy - s * 0.95, cx + s * 1.45, cy + s * 0.15, cx, cy + s * 0.95);
  ctx.closePath();
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = '#3B0813';
  ctx.stroke();
}

export const STARTER_TEMPLATES: StarterTemplate[] = [
  {
    id: 'butterfly',
    name: 'Бабочка (брошь)',
    defaultWidthMm: 90,
    generateDataUrl: () => {
      const c = document.createElement('canvas');
      c.width = 800;
      c.height = 680;
      const ctx = c.getContext('2d')!;
      drawButterfly(ctx, c.width, c.height);
      return c.toDataURL('image/png');
    },
  },
  {
    id: 'lotus',
    name: 'Цветок лотоса',
    defaultWidthMm: 100,
    generateDataUrl: () => {
      const c = document.createElement('canvas');
      c.width = 760;
      c.height = 680;
      const ctx = c.getContext('2d')!;
      drawLotus(ctx, c.width, c.height);
      return c.toDataURL('image/png');
    },
  },
  {
    id: 'heart',
    name: 'Сердце градиент',
    defaultWidthMm: 75,
    generateDataUrl: () => {
      const c = document.createElement('canvas');
      c.width = 720;
      c.height = 680;
      const ctx = c.getContext('2d')!;
      drawHeart(ctx, c.width, c.height);
      return c.toDataURL('image/png');
    },
  },
];
