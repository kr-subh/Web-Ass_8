"use client";

import { useEffect, useRef } from "react";

interface Point3D {
  x: number;
  y: number;
  z: number;
  pulseOffset: number;
  isHot: boolean;
}

export default function InteractiveGlobe3D({
  active = false,
}: {
  active?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerRef = useRef({ x: 0, y: 0, hovering: false });
  const activeRef = useRef(active);

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const size = 260;
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.scale(dpr, dpr);

    // Fibonacci sphere distribution for even 3D nodes
    const count = 88;
    const points: Point3D[] = [];
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));

    for (let i = 0; i < count; i++) {
      const y = 1 - (i / (count - 1)) * 2;
      const radiusAtY = Math.sqrt(1 - y * y);
      const theta = goldenAngle * i;
      points.push({
        x: Math.cos(theta) * radiusAtY,
        y,
        z: Math.sin(theta) * radiusAtY,
        pulseOffset: i * 0.35,
        isHot: i % 7 === 0,
      });
    }

    let angleY = 0;
    let angleX = 0.25;
    let rafId = 0;

    function render(time: number) {
      if (!ctx) return;
      const t = time * 0.001;
      const speed = activeRef.current ? 0.022 : 0.006;

      if (pointerRef.current.hovering) {
        const targetX = pointerRef.current.y * 0.65;
        angleX += (targetX - angleX) * 0.08;
        angleY += speed + pointerRef.current.x * 0.025;
      } else {
        angleX += (0.25 - angleX) * 0.03;
        angleY += speed;
      }

      ctx.clearRect(0, 0, size, size);

      const cx = size / 2;
      const cy = size / 2;
      const R = 92;

      // Subtle atmospheric glow behind orb
      const grad = ctx.createRadialGradient(cx, cy, 12, cx, cy, R * 1.25);
      grad.addColorStop(
        0,
        activeRef.current ? "rgba(249, 115, 22, 0.28)" : "rgba(249, 115, 22, 0.16)"
      );
      grad.addColorStop(0.55, "rgba(56, 189, 248, 0.06)");
      grad.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 1.25, 0, Math.PI * 2);
      ctx.fill();

      // Rotate & project all 3D points
      const cosY = Math.cos(angleY);
      const sinY = Math.sin(angleY);
      const cosX = Math.cos(angleX);
      const sinX = Math.sin(angleX);

      const projected = points.map((p) => {
        const x1 = p.x * cosY - p.z * sinY;
        const z1 = p.z * cosY + p.x * sinY;
        const y2 = p.y * cosX - z1 * sinX;
        const z2 = z1 * cosX + p.y * sinX;

        const perspective = 2.6 / (2.6 - z2);
        return {
          sx: cx + x1 * R * perspective,
          sy: cy + y2 * R * perspective,
          z: z2,
          scale: perspective,
          pulseOffset: p.pulseOffset,
          isHot: p.isHot,
        };
      });

      // Draw wireframe connections between nearby 3D points
      ctx.lineWidth = 0.75;
      for (let i = 0; i < projected.length; i++) {
        const a = projected[i];
        if (a.z < -0.35) continue;
        for (let j = i + 1; j < projected.length; j++) {
          const b = projected[j];
          if (b.z < -0.35) continue;
          const dx = a.sx - b.sx;
          const dy = a.sy - b.sy;
          const dist = dx * dx + dy * dy;
          if (dist < 1450) {
            const depthAlpha = Math.max(0, ((a.z + b.z) * 0.5 + 0.6) * 0.22);
            ctx.strokeStyle =
              a.isHot || b.isHot
                ? `rgba(251, 146, 60, ${depthAlpha * 1.4})`
                : `rgba(148, 163, 184, ${depthAlpha})`;
            ctx.beginPath();
            ctx.moveTo(a.sx, a.sy);
            ctx.lineTo(b.sx, b.sy);
            ctx.stroke();
          }
        }
      }

      // Depth-sort and draw nodes
      projected
        .slice()
        .sort((a, b) => a.z - b.z)
        .forEach((p) => {
          const alpha = Math.max(0.15, (p.z + 1) * 0.5);
          const pulse = 0.5 + 0.5 * Math.sin(t * 3 + p.pulseOffset);
          const r = (p.isHot ? 2.6 + pulse * 1.4 : 1.7) * p.scale;

          ctx.fillStyle = p.isHot
            ? `rgba(249, 115, 22, ${Math.min(1, alpha + 0.25)})`
            : `rgba(226, 232, 240, ${alpha * 0.85})`;
          ctx.beginPath();
          ctx.arc(p.sx, p.sy, r, 0, Math.PI * 2);
          ctx.fill();
        });

      // Outer orbital ring
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(t * 0.25);
      ctx.strokeStyle = activeRef.current
        ? "rgba(249, 115, 22, 0.35)"
        : "rgba(255, 255, 255, 0.08)";
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 8]);
      ctx.beginPath();
      ctx.ellipse(0, 0, R * 1.18, R * 0.42, 0.35, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      rafId = requestAnimationFrame(render);
    }

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, []);

  return (
    <div
      className="relative flex items-center justify-center select-none cursor-grab active:cursor-grabbing"
      onMouseMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        pointerRef.current = {
          x: ((e.clientX - rect.left) / rect.width) * 2 - 1,
          y: ((e.clientY - rect.top) / rect.height) * 2 - 1,
          hovering: true,
        };
      }}
      onMouseLeave={() => {
        pointerRef.current.hovering = false;
      }}
    >
      <canvas
        ref={canvasRef}
        style={{ width: 260, height: 260 }}
        aria-label="Interactive 3D Web Knowledge Orb"
      />
    </div>
  );
}
