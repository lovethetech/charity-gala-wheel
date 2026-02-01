"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import cfg from "../config/wheel.json";

type Slice = {
  id: string;
  label: string;
  emoji: string;
  weight: number;
};

type Config = {
  title: string;
  subtitle: string;
  slices: Slice[];
  redeemMessage: string;
  thanksMessage?: string;
  ticketUrl?: string;
};

const config = cfg as Config;

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

function weightedPick(items: Slice[]) {
  const total = items.reduce((sum, s) => sum + s.weight, 0);
  let r = Math.random() * total;
  for (const s of items) {
    r -= s.weight;
    if (r <= 0) return s;
  }
  return items[items.length - 1];
}

function normalizeAngle(a: number) {
  const twoPi = Math.PI * 2;
  return ((a % twoPi) + twoPi) % twoPi;
}

export default function WheelKiosk() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const rotation = useRef(0); // radians
  const animRef = useRef<number | null>(null);

  // cache canvas metrics so we don't recompute/resize every frame
  const metricsRef = useRef({
    dpr: 1,
    w: 600,
    h: 600,
    cx: 300,
    cy: 300,
    r: 260
  });

  const [spinning, setSpinning] = useState(false);
  const [result, setResult] = useState<Slice | null>(null);
  const [showTicketPrompt, setShowTicketPrompt] = useState(false);

  const slices = useMemo(() => config.slices, []);

  function setupCanvasSize() {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const dpr = window.devicePixelRatio || 1;
    const size = Math.min(720, Math.floor(window.innerWidth * 0.9));
    const w = size;
    const h = size;

    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;

    metricsRef.current = {
      dpr,
      w,
      h,
      cx: w / 2,
      cy: h / 2,
      r: w * 0.46
    };
  }

  function drawWheel() {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const { dpr, w, h, cx, cy, r } = metricsRef.current;

    // IMPORTANT: set transform, but do NOT resize here
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // outer soft ring
    ctx.beginPath();
    ctx.arc(cx, cy, r + 12, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255,255,255,0.04)";
    ctx.fill();

    const n = slices.length;
    const sliceAngle = (Math.PI * 2) / n;

    // slices
    for (let i = 0; i < n; i++) {
      const start = rotation.current + i * sliceAngle;
      const end = start + sliceAngle;

      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, r, start, end);
      ctx.closePath();

      ctx.fillStyle = i % 2 === 0 ? "#111" : "#1b1b1b";
      ctx.fill();

      ctx.strokeStyle = "rgba(255,255,255,0.10)";
      ctx.lineWidth = 2;
      ctx.stroke();

      // label
      const mid = (start + end) / 2;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(mid);

      ctx.textAlign = "right";
      ctx.fillStyle = "white";
      ctx.font = "600 18px system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
      ctx.fillText(`${slices[i].emoji} ${slices[i].label}`, r - 14, 7);

      ctx.restore();
    }

    // center hub
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.18, 0, Math.PI * 2);
    ctx.fillStyle = "#0b0b0b";
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.20)";
    ctx.lineWidth = 3;
    ctx.stroke();

    // center text
    ctx.fillStyle = "white";
    ctx.textAlign = "center";
    ctx.font = "800 20px system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
    ctx.fillText("SPIN", cx, cy + 7);

    // pointer
    ctx.save();
    ctx.translate(cx, cy - r - 10);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-16, -26);
    ctx.lineTo(16, -26);
    ctx.closePath();
    ctx.fillStyle = "white";
    ctx.fill();
    ctx.restore();
  }

  useEffect(() => {
    setupCanvasSize();
    drawWheel();

    const onResize = () => {
      setupCanvasSize();
      drawWheel();
    };

    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function getIndexUnderPointer(rot: number) {
    const n = slices.length;
    const sliceAngle = (Math.PI * 2) / n;
    const pointerAngle = normalizeAngle(-Math.PI / 2 - rot);
    const idx = Math.floor(pointerAngle / sliceAngle);
    return clamp(idx, 0, n - 1);
  }

  function spin() {
    if (spinning) return;

    setSpinning(true);
    setResult(null);
    setShowTicketPrompt(false);

    const picked = weightedPick(slices);
    const index = slices.findIndex((s) => s.id === picked.id);

    const n = slices.length;
    const sliceAngle = (Math.PI * 2) / n;

    // align picked slice center to pointer (-PI/2)
    const pickedCenter = (index + 0.5) * sliceAngle;
    const desired = -Math.PI / 2 - pickedCenter;

    // keep target rotation small-ish + consistent
    const extraSpins = 7; // consistent speed feel
    const targetRotation = desired + extraSpins * Math.PI * 2;

    const startRotation = rotation.current;
    const duration = 3200; // slightly faster and consistent
    const start = performance.now();

    const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

    const frame = (now: number) => {
      const t = clamp((now - start) / duration, 0, 1);
      const e = easeOutCubic(t);

      rotation.current = startRotation + (targetRotation - startRotation) * e;
      drawWheel();

      if (t < 1) {
        animRef.current = requestAnimationFrame(frame);
      } else {
        // normalize rotation to prevent it growing huge over many spins
        rotation.current = normalizeAngle(rotation.current);

        const landedIdx = getIndexUnderPointer(rotation.current);
        setResult(slices[landedIdx]);
        setSpinning(false);

        setTimeout(() => setShowTicketPrompt(true), 900);
      }
    };

    if (animRef.current) cancelAnimationFrame(animRef.current);
    animRef.current = requestAnimationFrame(frame);
  }

  return (
    <div className="min-h-screen bg-black text-white flex flex-col items-center justify-start p-6">
      <div className="text-center mt-4">
        <div className="text-4xl font-extrabold">{config.title}</div>
        <div className="mt-2 text-sm opacity-80">{config.subtitle}</div>
      </div>

      <div className="mt-8 flex flex-col items-center">
        <canvas ref={canvasRef} className="rounded-[28px] shadow-2xl shadow-white/10" />

        <button
          onClick={spin}
          disabled={spinning}
          className="mt-8 w-[320px] h-[76px] rounded-2xl bg-white text-black text-2xl font-extrabold disabled:opacity-40"
        >
          {spinning ? "Spinning..." : "SPIN 🎡"}
        </button>
      </div>

      {result && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-6">
          <div className="w-full max-w-xl rounded-3xl bg-white text-black p-8 shadow-2xl">
            <div className="text-sm font-semibold opacity-70">RESULT</div>

            <div className="mt-2 text-4xl font-extrabold">
              {result.emoji} {result.label}
            </div>

            <div className="mt-4 text-lg font-semibold">{config.redeemMessage}</div>
            {config.thanksMessage && <div className="mt-1 opacity-80">{config.thanksMessage}</div>}

            {showTicketPrompt && config.ticketUrl && (
              <div className="mt-6 rounded-2xl bg-gray-100 p-5">
                <div className="text-lg font-extrabold">Want to buy a ticket? 🎟️</div>
                <div className="mt-1 text-sm opacity-80">
                  Support the cause and lock your spot for the night.
                </div>

                <div className="mt-4 flex gap-3">
                  <button
                    onClick={() => window.open(config.ticketUrl!, "_blank")}
                    className="flex-1 h-14 rounded-2xl bg-black text-white text-lg font-bold"
                  >
                    Yes — Buy Ticket
                  </button>

                  <button
                    onClick={() => setShowTicketPrompt(false)}
                    className="flex-1 h-14 rounded-2xl bg-white border border-black/10 text-black text-lg font-bold"
                  >
                    Not Now
                  </button>
                </div>
              </div>
            )}

            <div className="mt-7 flex gap-3">
              <button
                onClick={() => {
                  setResult(null);
                  setShowTicketPrompt(false);
                }}
                className="flex-1 h-14 rounded-2xl bg-black text-white text-lg font-bold"
              >
                Close
              </button>

              <button
                onClick={() => {
                  setResult(null);
                  setShowTicketPrompt(false);
                  spin();
                }}
                className="flex-1 h-14 rounded-2xl bg-gray-200 text-black text-lg font-bold"
              >
                Spin Again
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
