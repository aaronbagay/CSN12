// 7-column week grid with 200 events, drag-to-move (mouse), and a scroll smoothness meter.
import { useEffect, useMemo, useRef, useState } from "react";

const HOUR_PX = 48;
const MIN_PX = HOUR_PX / 60;
const SNAP = 15;

interface Ev {
  id: number;
  day: number; // 0..6
  start: number; // minutes from 00:00
  len: number; // minutes
}

function makeEvents(n: number): Ev[] {
  let s = 12345;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  return Array.from({ length: n }, (_, id) => {
    const len = 30 + Math.floor(rnd() * 4) * 30;
    const start = Math.floor(rnd() * ((24 * 60 - len) / SNAP)) * SNAP;
    return { id, day: Math.floor(rnd() * 7), start, len };
  });
}

const fmt = (m: number) =>
  `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export interface ScrollStats {
  frames: number;
  avgMs: number;
  worstMs: number;
  slowPct: number;
}

export function WeekGrid({ onStats }: { onStats: (s: ScrollStats) => void }) {
  const [events, setEvents] = useState(() => makeEvents(200));
  const bodyRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; day: number; start: number } | null>(null);
  const frameTimes = useRef<number[]>([]);
  const lastScroll = useRef(0);
  const raf = useRef(0);

  const hours = useMemo(() => Array.from({ length: 24 }, (_, h) => h), []);

  // Sample frame times while scrolling.
  const onScroll = () => {
    lastScroll.current = performance.now();
    if (raf.current) return;
    let prev = performance.now();
    const tick = (now: number) => {
      frameTimes.current.push(now - prev);
      prev = now;
      if (now - lastScroll.current < 150) {
        raf.current = requestAnimationFrame(tick);
      } else {
        raf.current = 0;
        report(); // scroll ended: wheel, touch and scrollbar drags all end up here
      }
    };
    raf.current = requestAnimationFrame(tick);
  };

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  function report() {
    const f = frameTimes.current;
    if (f.length < 5) return; // too short to say anything
    onStats({
      frames: f.length,
      avgMs: f.reduce((a, b) => a + b, 0) / f.length,
      worstMs: Math.max(...f),
      slowPct: (f.filter((x) => x > 20).length / f.length) * 100,
    });
    frameTimes.current = [];
  }

  const onDown = (e: React.PointerEvent, ev: Ev) => {
    if (e.pointerType !== "mouse") return; // touch keeps scrolling the grid
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { id: ev.id, x: e.clientX, y: e.clientY, day: ev.day, start: ev.start };
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    const body = bodyRef.current;
    if (!d || !body) return;
    const colW = body.clientWidth / 7;
    const day = Math.min(6, Math.max(0, d.day + Math.round((e.clientX - d.x) / colW)));
    const raw = d.start + (e.clientY - d.y) / MIN_PX;
    const start = Math.min(24 * 60 - 30, Math.max(0, Math.round(raw / SNAP) * SNAP));
    setEvents((all) => all.map((x) => (x.id === d.id ? { ...x, day, start } : x)));
  };
  const onUp = () => {
    drag.current = null;
  };

  return (
    <div className="grid-wrap">
      <div className="grid-head">
        {DAYS.map((d) => (
          <div key={d}>{d}</div>
        ))}
      </div>
      <div className="grid-scroll" onScroll={onScroll}>
        <div className="grid-body" ref={bodyRef} style={{ height: 24 * HOUR_PX }}>
          {hours.map((h) => (
            <div key={h} className="hour-line" style={{ top: h * HOUR_PX }}>
              <span>{String(h).padStart(2, "0")}:00</span>
            </div>
          ))}
          {events.map((ev) => (
            <div
              key={ev.id}
              className="ev"
              style={{
                left: `${(ev.day / 7) * 100}%`,
                width: `${100 / 7 - 1}%`,
                top: ev.start * MIN_PX,
                height: ev.len * MIN_PX - 2,
              }}
              onPointerDown={(e) => onDown(e, ev)}
              onPointerMove={onMove}
              onPointerUp={onUp}
            >
              {fmt(ev.start)} #{ev.id}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
