// Demo Mode's stand-in for the camera picture: a simple drawn person that follows the simulated landmarks.

import { LM, type Landmark } from "../core/metrics.ts";

export function drawDemoFigure(ctx: CanvasRenderingContext2D, lms: Landmark[], w: number, h: number) {
  const p = (i: number) => ({ x: lms[i].x * w, y: lms[i].y * h });
  const ls = p(LM.leftShoulder), rs = p(LM.rightShoulder), nose = p(LM.nose);
  const mid = { x: (ls.x + rs.x) / 2, y: (ls.y + rs.y) / 2 };
  ctx.save();
  ctx.lineWidth = 4;
  ctx.lineJoin = ctx.lineCap = "round";
  ctx.strokeStyle = "#3b2f28";

  // Neck, then the jumper over it, then the head.
  ctx.fillStyle = "#e9b98f";
  ctx.beginPath();
  ctx.moveTo(nose.x - 38, nose.y);
  ctx.lineTo(mid.x - 46, mid.y + 6);
  ctx.lineTo(mid.x + 46, mid.y + 6);
  ctx.lineTo(nose.x + 38, nose.y);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#7f9fe8";
  ctx.beginPath();
  ctx.moveTo(rs.x - 42, h + 10);
  ctx.quadraticCurveTo(rs.x - 40, rs.y - 6, rs.x + 24, rs.y - 14);
  ctx.quadraticCurveTo(mid.x, mid.y + 22, ls.x - 24, ls.y - 14);
  ctx.quadraticCurveTo(ls.x + 40, ls.y - 6, ls.x + 42, h + 10);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#f0c8a0";
  ctx.beginPath();
  ctx.ellipse(nose.x, nose.y - 12, 72, 92, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#9a6a48";
  ctx.beginPath();
  ctx.ellipse(nose.x, nose.y - 48, 76, 62, 0, Math.PI, 0);
  ctx.quadraticCurveTo(nose.x + 10, nose.y - 74, nose.x - 76, nose.y - 48);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}
