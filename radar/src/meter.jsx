import { useLayer } from "./layers";
import React, {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  ChevronLeft,
  ChevronRight,
  Orbit,
  Maximize2,
  X,
  AudioLines,
  ChartLine,
  ChartArea,
  Grip,
} from "lucide-react";
import { createPortal } from "react-dom";
import { engine } from "./liquid";

function quiet() {
  return (
    document.documentElement.dataset.motion === "off" ||
    matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}
const clamp = (n, lo, hi) => Math.max(lo, Math.min(n, hi));

// All open apps share one setting. Never store the plotted data or text.
const setting = "research-desk-light";
let level;
const listeners = new Set();
function getLevel() {
  if (level == null) {
    level = 75;
    try {
      const saved = localStorage.getItem(setting);
      if (saved !== null && Number.isFinite(+saved))
        level = clamp(Math.round(+saved), 0, 100);
    } catch {}
  }
  return level;
}
function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function persist() {
  try {
    localStorage.setItem(setting, String(level));
  } catch {}
}
function adjust(n) {
  const prev = level;
  level = clamp(Math.round(n), 0, 100);
  document.documentElement.style.setProperty("--glow", level / 100);
  if (!prev && level) window.dispatchEvent(new Event("desk-light"));
  listeners.forEach((f) => f());
}
const trail = "M 89.49 270.51 A128 128 0 1 1 270.51 270.51";
const marks = Array.from({ length: 51 }, (_, i) => i);
function Dial({ large }) {
  const value = useSyncExternalStore(subscribe, getLevel);
  const id = useId(),
    disc = useRef(),
    handle = useRef(),
    fill = useRef(),
    number = useRef(),
    ticks = useRef();
  const state = useRef({ at: large ? value : 0, v: 0, grip: null });
  useLayoutEffect(() => {
    const s = state.current;
    let frame,
      prev = 0;
    function turn(now) {
      const dt = prev ? Math.min(0.04, (now - prev) * 0.001) : 1 / 60;
      prev = now;
      const delta = value - s.at;
      if (
        quiet() ||
        !disc.current.getClientRects().length ||
        (Math.abs(delta) < 0.015 && Math.abs(s.v) < 0.1)
      ) {
        s.at = value;
        s.v = 0;
      } else {
        for (let k = 0; k < 4; k++) {
          s.v += (((value - s.at) * 490 - s.v * 34) * dt) / 4;
          s.at += (s.v * dt) / 4;
        }
        frame = requestAnimationFrame(turn);
      }
      const n = clamp(s.at, 0, 100),
        a = n * 2.7 - 135,
        r = (a * Math.PI) / 180;
      fill.current.setAttribute("stroke-dasharray", n + " 101");
      fill.current.style.opacity = Math.min(1, n);
      number.current.textContent = Math.round(n);
      const stretch = 1 + Math.min(0.15, Math.abs(s.v) * 0.00065);
      handle.current.style.transform =
        "translate(" +
        (((Math.sin(r) * 128) / 360) * 100) / 0.26 +
        "%," +
        (((-Math.cos(r) * 128) / 360) * 100) / 0.18 +
        "%) rotate(" +
        a +
        "deg) scale(" +
        stretch +
        ",1)";
      Array.from(ticks.current.children).forEach((el, i) =>
        el.setAttribute("stroke", i * 2 <= n && n > 0 ? "#f78a47" : "#cbc9d3"),
      );
    }
    document.documentElement.style.setProperty("--glow", value / 100);
    turn(performance.now());
    return () => cancelAnimationFrame(frame);
  }, [value]);
  function move(e) {
    const b = e.currentTarget.getBoundingClientRect(),
      x = e.clientX - b.x - b.width / 2,
      y = e.clientY - b.y - b.height / 2;
    if (Math.hypot(x, y) < b.width * 0.19) return;
    let a = (Math.atan2(x, -y) * 180) / Math.PI;
    if (Math.abs(a) > 170) a = getLevel() > 50 ? 135 : -135;
    adjust((a + 135) / 2.7);
  }
  function end(e) {
    if (state.current.grip === e.pointerId) {
      state.current.grip = null;
      persist();
    }
  }
  return (
    <div
      className="light-dial"
      ref={disc}
      role="slider"
      tabIndex={0}
      aria-label="操作バーの光量"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
      aria-valuetext={value + "%"}
      title="操作バーの光量をドラッグまたは矢印キーで調整"
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0) return;
        state.current.grip = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        move(e);
      }}
      onPointerMove={(e) => {
        if (state.current.grip === e.pointerId) move(e);
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
      onKeyDown={(e) => {
        const n = {
          Home: 0,
          End: 100,
          ArrowLeft: value - 1,
          ArrowRight: value + 1,
          ArrowDown: value - 1,
          ArrowUp: value + 1,
          PageDown: value - 10,
          PageUp: value + 10,
        }[e.key];
        if (n !== undefined) {
          e.preventDefault();
          adjust(n);
          persist();
        }
      }}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 360 360"
        fill="none"
        strokeLinecap="round"
      >
        <defs>
          <linearGradient id={id}>
            <stop stopColor="#ffbb50" />
            <stop offset="1" stopColor="#ff6149" />
          </linearGradient>
        </defs>
        <g ref={ticks} strokeWidth={large ? 1.8 : 3}>
          {marks.map((i) => (
            <path
              key={i}
              transform={"rotate(" + (-135 + i * 5.4) + " 180 180)"}
              d={i % 5 ? "M180 18v7" : "M180 16v13"}
            />
          ))}
        </g>
        <path d={trail} stroke="#dedde4" strokeWidth="25" />
        <path
          d={trail}
          ref={fill}
          pathLength="100"
          stroke={"url(#" + id + ")"}
          strokeWidth="25"
        />
      </svg>
      <div className="dial-value" aria-hidden="true">
        <span>
          <b ref={number} />
          <sup>%</sup>
        </span>
        光量
      </div>
      <div className="dial-glint" ref={handle} aria-hidden="true" />
    </div>
  );
}

const types = [
  ["棒グラフ", AudioLines],
  ["折れ線", ChartLine],
  ["ドット", Grip],
  ["面グラフ", ChartArea],
];
function ChartPicker({ mode, select }) {
  const drag = useRef(null),
    [pos, set] = useState(null);
  function point(e) {
    const b = e.currentTarget.getBoundingClientRect();
    return clamp(((e.clientX - b.x) * 4) / b.width - 0.5, 0, 3);
  }
  function choose(e, i) {
    select(i);
    e.currentTarget
      .querySelectorAll("button")
      [i].focus({ preventScroll: true });
  }
  function cancel() {
    drag.current = null;
    set(null);
  }
  return (
    <div
      className="chart-picker"
      role="group"
      aria-label="ミニグラフの表示"
      data-grip={pos !== null}
      style={{ "--mode": pos ?? mode }}
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0) return;
        drag.current = {
          id: e.pointerId,
          offset: Math.abs(point(e) - mode) < 0.5 ? point(e) - mode : 0,
          x: e.clientX,
        };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (
          drag.current?.id === e.pointerId &&
          Math.abs(e.clientX - drag.current.x) > 3
        )
          set(clamp(point(e) - drag.current.offset, 0, 3));
      }}
      onPointerUp={(e) => {
        if (drag.current?.id !== e.pointerId) return;
        choose(
          e,
          Math.round(
            pos == null
              ? point(e)
              : clamp(point(e) - drag.current.offset, 0, 3),
          ),
        );
        cancel();
      }}
      onLostPointerCapture={cancel}
      onPointerCancel={cancel}
      onKeyDown={(e) => {
        const k = {
          Home: 0,
          End: 3,
          ArrowLeft: (mode + 3) % 4,
          ArrowRight: (mode + 1) % 4,
        }[e.key];
        if (k !== undefined) {
          e.preventDefault();
          choose(e, k);
        }
      }}
    >
      <i aria-hidden="true" className="glass-slide" />
      {types.map(([title, Icon], i) => (
        <button
          key={title}
          type="button"
          title={title}
          aria-label={title}
          aria-pressed={mode === i}
          data-lit={Math.round(pos ?? mode) === i}
          tabIndex={i === mode ? 0 : -1}
          onClick={(e) => {
            if (!e.detail) select(i);
          }}
        >
          <Icon size={18} />
        </button>
      ))}
    </div>
  );
}
const format = (n) => n.toLocaleString("ja-JP", { maximumFractionDigits: 1 });
function label(item, unit) {
  return item.value == null ? "欠測" : format(item.value) + unit;
}
// Normalise only the drawing coordinates. Keep measured values in the
// readout, leave gaps at missing data, and never join across a gap.
function Shapes({ series, mode, active }) {
  const id = useId(),
    { items } = series;
  const max = series.max || Math.max(1, ...items.map((i) => i.value ?? 0));
  const raw = items.map((item) =>
    item.value == null ? null : item.value / max,
  );
  const [heights, update] = useState([]);
  const dest = JSON.stringify(raw);
  const last = useRef([]);
  useLayoutEffect(() => {
    const goal = JSON.parse(dest),
      from = last.current,
      start = performance.now();
    let frame;
    function step(t) {
      let p = quiet() ? 1 : clamp((t - start) / 420, 0, 1);
      const u = 1 - (1 - p) ** 3;
      const values = goal.map((v, i) =>
        v == null ? null : (from[i] ?? 0) * (1 - u) + v * u,
      );
      last.current = values;
      update(values);
      if (p < 1) frame = requestAnimationFrame(step);
    }
    step(start);
    return () => cancelAnimationFrame(frame);
  }, [dest]);
  const gap = 360 / items.length,
    width = Math.min(26, gap * 0.63);
  const points = raw.map((v, i) => ({
    x: (i + 0.5) * gap,
    y: v == null ? null : Math.max(0, heights[i] ?? 0) * 106,
  }));
  const parts = [];
  points.forEach(({ x, y }, i) => {
    if (y == null) return;
    if (i === 0 || points[i - 1].y == null) parts.push([]);
    parts.at(-1).push([x, 116 - y]);
  });
  const violet = "url(#" + id + ")";
  return (
    <svg
      viewBox="0 0 360 126"
      preserveAspectRatio="none"
      aria-hidden="true"
      className="mini-graph"
    >
      <defs>
        <linearGradient
          id={id}
          gradientUnits="userSpaceOnUse"
          x1="0"
          y1="4"
          x2="4"
          y2="122"
        >
          <stop stopColor="#b69afa" />
          <stop offset=".46" stopColor="#8852fc" />
          <stop offset="1" stopColor="#5725d4" />
        </linearGradient>
      </defs>
      <g key={mode} className="mini-shapes">
        {(mode === 1 || mode === 3) &&
          parts.map((part, k) => {
            const path = "M" + part.join(" L");
            return part.length === 1 ? (
              <circle
                key={k}
                cx={part[0][0]}
                cy={part[0][1]}
                r="6"
                fill="#7645e7"
              />
            ) : (
              <path
                key={k}
                d={path + (mode === 3 ? " V116 H" + part[0][0] + " Z" : "")}
                stroke={mode === 3 ? "#7d47f7" : "#804cf6"}
                strokeWidth={mode === 3 ? 2 : 6}
                fill={mode === 3 ? violet : "none"}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            );
          })}
        {points.map(({ x, y }, i) => {
          const mid = mode === 0 ? 63 : 116,
            base = mode === 0 ? mid - (y ?? 0) / 2 : 116 - y;
          if (y == null)
            return (
              <path
                key={i}
                d={"M" + (x - 3) + " " + mid + "h6"}
                stroke="#908ba8"
                strokeWidth="3"
              />
            );
          if ((mode === 0 || mode === 2) && y === 0)
            return <circle key={i} cx={x} cy={mid} r="2.8" fill="#8982a4" />;
          if (mode === 0)
            return (
              <rect
                key={i}
                x={x - width / 2}
                y={base}
                width={width}
                height={y}
                rx={width / 2}
                fill={active === i ? "#5425c4" : violet}
              />
            );
          if (mode === 2 && y > 0)
            return (
              <path
                key={i}
                d={"M" + x + " 116v-" + y}
                stroke={violet}
                strokeWidth={Math.min(gap * 0.55, 10)}
                strokeDasharray=".1 14"
                strokeLinecap="round"
              />
            );
          return null;
        })}
      </g>
      {active != null && (
        <g>
          <path
            d={"M" + points[active].x + " 2v122"}
            stroke="#5531b6"
            strokeDasharray="4 6"
            strokeWidth="2"
            opacity=".55"
          />
          <circle
            cx={points[active].x}
            cy={
              points[active].y == null
                ? mode === 0
                  ? 63
                  : 116
                : mode === 0
                  ? 63 - points[active].y / 2
                  : 116 - points[active].y
            }
            r="6"
            fill="#fff"
            stroke="#5927bd"
            strokeWidth="3"
          />
        </g>
      )}
    </svg>
  );
}
function Scope({ series, mode, select, large, open, index, onIndex }) {
  const { items, unit, title } = series,
    [hover, setHover] = useState(null);
  const mark = large ? onIndex : setHover;
  const active = large ? index : items[hover] ? hover : null;
  function hit(e) {
    const b = e.currentTarget.getBoundingClientRect();
    mark(
      clamp(
        Math.floor(((e.clientX - b.x) / b.width) * items.length),
        0,
        items.length - 1,
      ),
    );
  }
  const item = items[active];
  const readout = item
    ? item.name +
      "　" +
      label(item, unit) +
      (item.detail ? "　" + item.detail : "")
    : "";
  return (
    <div className="meter-body">
      <Dial large={large} />
      <div className="meter-plots">
        <div className="plot-glass">
          <div className="plot-label">
            <strong>{large ? types[mode][0] : title}</strong>
            {!large ? (
              <button
                type="button"
                onClick={(e) => open(0, e.currentTarget)}
                aria-label={title + "を拡大"}
                title="グラフと光量ダイヤルを拡大"
              >
                <Maximize2 size={15} />
              </button>
            ) : (
              <small>{items.length} 項目</small>
            )}
          </div>
          {items.length ? (
            <button
              className="plot-view"
              type="button"
              aria-label={title + "の値を確認"}
              title={large ? undefined : series.note}
              onPointerMove={hit}
              onPointerDown={(e) => {
                if (large && e.isPrimary)
                  e.currentTarget.setPointerCapture(e.pointerId);
                hit(e);
              }}
              onPointerLeave={(e) => {
                if (!large && e.pointerType === "mouse") mark(null);
              }}
              onFocus={() => {
                if (!large) mark((i) => i ?? 0);
              }}
              onBlur={() => {
                if (!large) mark(null);
              }}
              onClick={(e) => {
                if (!large) open(active ?? 0, e.currentTarget);
                else if (e.detail === 0)
                  mark(((active ?? -1) + 1) % items.length);
              }}
              onKeyDown={(e) => {
                const i = {
                  Home: 0,
                  End: items.length - 1,
                  ArrowLeft: (active ?? items.length) - 1,
                  ArrowRight: (active ?? -1) + 1,
                }[e.key];
                if (i != null) {
                  e.preventDefault();
                  mark(clamp(i, 0, items.length - 1));
                }
              }}
            >
              <Shapes series={series} mode={mode} active={active} />
            </button>
          ) : (
            <span className="no-measure">表示する値なし</span>
          )}
          {!large && (
            <span className="plot-tip" aria-live="polite">
              {readout}
            </span>
          )}
        </div>
        <ChartPicker mode={mode} select={select} />
      </div>
    </div>
  );
}

function Readout({ series, index, move }) {
  const bar = useRef(),
    canvas = useRef();
  const row = series.items[index];
  useLayoutEffect(() => {
    const el = bar.current,
      scene = engine(el, canvas.current, null, el, 0, 0);
    return () => scene.close();
  }, []);
  const count = series.items.length;
  return (
    <div className="meter-capsule">
      <div
        className="orbit-bar"
        ref={bar}
        role="group"
        aria-label="項目を選択"
        onKeyDown={(e) => {
          const next = {
            ArrowLeft: index - 1,
            ArrowRight: index + 1,
            Home: 0,
            End: count - 1,
          }[e.key];
          if (next != null) {
            e.preventDefault();
            move(next);
          }
        }}
      >
        <canvas ref={canvas} aria-hidden="true" />
        <button
          type="button"
          className="orbit-plus"
          aria-label="前の項目"
          disabled={count <= 1}
          onClick={() => move(index - 1)}
        >
          <ChevronLeft size={23} />
        </button>
        <div className="meter-readout" aria-live="polite" aria-atomic="true">
          <div key={index}>
            <small>
              {index + 1} / {count}
              {row.detail && "　" + row.detail}
            </small>
            <span title={row.name}>{row.name}</span>
          </div>
          <strong>{label(row, series.unit)}</strong>
        </div>
        <button
          type="button"
          className="liquid-run"
          aria-label="次の項目"
          disabled={count <= 1}
          onClick={() => move(index + 1)}
        >
          <ChevronRight size={23} />
        </button>
      </div>
    </div>
  );
}
function Detail({ series, mode, select, close, initial, origin }) {
  const [cursor, set] = useState(initial);
  const count = series.items.length;
  const index = count ? clamp(cursor, 0, count - 1) : null;
  const move = (n) => {
    if (count) set((n + count) % count);
  };
  const dialog = useRef();
  const closeLayer = useLayer(dialog, origin, close);
  return createPortal(
    <dialog
      ref={dialog}
      className="meter-detail"
      aria-label={series.title + "の詳細"}
      onCancel={(e) => {
        e.preventDefault();
        closeLayer();
      }}
      onClick={(e) => {
        if (e.target === dialog.current) closeLayer();
      }}
    >
      <div className="meter-sheet">
        <div className="row between">
          <h2 className="row">
            <Orbit size={26} />
            {series.title}
          </h2>
          <button
            type="button"
            className="icon"
            aria-label="閉じる"
            onClick={closeLayer}
            autoFocus
          >
            <X size={20} />
          </button>
        </div>
        <Scope
          series={series}
          mode={mode}
          select={select}
          large
          index={index}
          onIndex={move}
        />
        {count > 0 && <Readout series={series} index={index} move={move} />}
        <p className="meter-note">{series.note}</p>
        {count > 0 && (
          <details className="meter-values">
            <summary>数値一覧（{count}項目）</summary>
            <div
              className="meter-table"
              role="region"
              aria-label="グラフの内訳"
            >
              {series.items.map((v, i) => (
                <button
                  type="button"
                  key={i}
                  onClick={() => move(i)}
                  aria-pressed={i === index}
                >
                  <span>{v.name}</span>
                  {v.detail && <small>{v.detail}</small>}
                  <strong>{label(v, series.unit)}</strong>
                </button>
              ))}
            </div>
          </details>
        )}
        <small>
          円形ダイヤルを回すと全アプリの操作バーの光量が変わります。
        </small>
      </div>
    </dialog>,
    document.body,
  );
}
export function Meter({ series }) {
  const [mode, select] = useState(0),
    [open, show] = useState(null);
  return (
    <section className="result-meter" aria-label="光量と集計">
      <Scope
        series={series}
        mode={mode}
        select={select}
        open={(i, origin) => show({ i, origin })}
      />
      {open !== null && (
        <Detail
          initial={open.i}
          origin={open.origin}
          series={series}
          mode={mode}
          select={select}
          close={() => show(null)}
        />
      )}
    </section>
  );
}
