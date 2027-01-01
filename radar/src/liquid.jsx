import { createPortal } from "react-dom";
import { useDock } from "./studio";
import { useActivity } from "./activity";
import {
  ChartColumn,
  ChartSpline,
  Search,
  ScanLine,
  Layers3,
  ClipboardCheck,
  FileText,
  ListChecks,
  BookOpen,
  MessageSquareText,
  ChartNoAxesCombined as Graph,
  GitFork,
  SlidersHorizontal,
  PenLine,
  FileSearch,
  Table2,
  CircleDashed,
} from "lucide-react";
import React, { useLayoutEffect, useRef, useState } from "react";
import {
  ArrowUp,
  LoaderCircle,
  Pause,
  Play,
  Plus,
  FileUp,
  Settings2,
  ChartNoAxesCombined,
  MessageCircle,
} from "lucide-react";
import { makeSurface, particleCloud } from "./liquid-render";

const motionKey = "research-desk-motion";
export function stopped() {
  try {
    return localStorage.getItem(motionKey) === "off";
  } catch {
    return false;
  }
}
export function MotionButton() {
  const [paused, set] = useState(stopped);
  useLayoutEffect(() => {document.documentElement.dataset.motion=paused?"off":"on"},[paused]);
  useLayoutEffect(() => {
    const sync = (e) => set(e.detail);
    window.addEventListener("desk-motion", sync);
    return () => window.removeEventListener("desk-motion", sync);
  }, []);
  return (
    <button
      className="icon motion"
      type="button"
      aria-pressed={paused}
      title={paused ? "流体の動きを再開" : "流体の動きを止める"}
      onClick={() => {
        set(!paused);
        try {
          localStorage.setItem(motionKey, paused ? "on" : "off");
        } catch {}
        window.dispatchEvent(
          new CustomEvent("desk-motion", { detail: !paused }),
        );
      }}
    >
      {paused ? <Play size={16} /> : <Pause size={16} />}
    </button>
  );
}
const clamp = (x, l, h) => Math.min(h, Math.max(l, x));
// A readout uses the same ribbon as the analysis controls, without a mode switch.
export function engine(root, canvas, track, action, initial, phase) {
  const buttons = track?.querySelectorAll("button");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let paused = stopped(),
    visible = true,
    active = false,
    dragging = false,
    aim = initial,
    x = initial,
    v = 0,
    hover = 0,
    over = false,
    activity = 0,
    t = phase * 0.17,
    prev = 0,
    frame = 0,
    disposed = false,
    unit = 0;
  const light = makeSurface(canvas);
  let cloud;
  if (light) root.classList.add("lit");
  function wake() {
    if (!disposed && visible && !document.hidden && !frame)
      frame = requestAnimationFrame(paint);
  }
  function size() {
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return;
    unit = buttons ? track.clientWidth / buttons.length : 1;
    light?.size(
      canvas.offsetWidth,
      canvas.offsetHeight,
      action.offsetHeight / 2,
    );
    wake();
  }
  function paint(now) {
    frame = 0;
    if (!unit || disposed || !visible || document.hidden) return;
    const still = reduced.matches || paused;
    if (
      !still &&
      !dragging &&
      !over &&
      Math.abs(aim - x) < 0.001 &&
      now - prev < 32
    ) {
      wake();
      return;
    }
    const dt = clamp((now - prev) * 0.001, 0.001, 0.05);
    prev = now;
    if (still) {
      x = aim;
      v = 0;
      hover = 0;
      activity = Number(active);
    } else {
      const k = dragging ? 38 : 21;
      for (let i = 0; i < 4; i++) {
        v += (((aim - x) * k * k - v * k * (dragging ? 1.65 : 1.32)) * dt) / 4;
        x += (v * dt) / 4;
      }
      hover += ((over ? 1 : 0) - hover) * dt * 12;
      activity +=
        (Number(active) - activity) * (1 - Math.exp(-dt * (active ? 7 : 3)));
      t += dt * (0.41 + activity * 2.94 + hover * 0.16);
    }
    const stretch =
      1 +
      Math.min(0.17, Math.abs(v) * 0.009) +
      (!still && dragging ? 0.047 : 0);
    if (buttons) {
      const nearest = clamp(Math.round(x), 0, buttons.length - 1);
      if (track.dataset.point !== String(nearest)) {
        track.dataset.point = nearest;
        buttons.forEach((el, i) => (el.dataset.lit = i === nearest));
      }
      track.style.setProperty("--lens-x", x * unit + "px");
      track.style.setProperty("--stretch", stretch);
    }
    const lit =
      light &&
      document.documentElement.style.getPropertyValue("--glow") !== "0";
    if (lit) light.draw(t, track ? activity : 0.47);
    cloud?.(t, dt, still);
    if (
      !still &&
      (lit || cloud || Math.abs(v) > 0.001 || Math.abs(x - aim) > 0.0001)
    )
      wake();
  }
  function motion(e) {
    if (e?.type === "desk-motion") paused = e.detail;
    root.classList.toggle("still", reduced.matches || paused);
    wake();
  }
  function enter() {
    over = true;
    wake();
  }
  function leave() {
    over = false;
    wake();
  }
  const observer = new ResizeObserver(size);
  observer.observe(root);
  if (track) observer.observe(track);
  observer.observe(action);
  const io = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    wake();
  });
  io.observe(root);
  const events = [
    [document, "visibilitychange", wake],
    [window, "desk-motion", motion],
    [window, "desk-light", wake],
    [reduced, "change", motion],
    [action, "pointerenter", enter],
    [action, "pointerleave", leave],
  ];
  events.forEach(([target, k, f]) => target.addEventListener(k, f));
  size();
  motion();
  return {
    select(i, drag = false) {
      aim = i;
      dragging = drag;
      wake();
    },
    pending(b) {
      if (b && !active && !paused && !reduced.matches)
        action.animate(
          [
            { transform: "scale(1)" },
            {
              transform: "scale(1.023)",
              filter: "brightness(1.44)",
              offset: 0.32,
            },
            { transform: "scale(1)" },
          ],
          { duration: 570, easing: "ease-out" },
        );
      if (b !== active)
        cloud = b ? particleCloud(root.querySelector(".orbit-wave")) : null;
      active = b;
      wake();
    },
    close() {
      disposed = true;
      cancelAnimationFrame(frame);
      io.disconnect();
      observer.disconnect();
      events.forEach(([target, k, f]) => target.removeEventListener(k, f));
      light?.close();
    },
  };
}

function Extras({ anchor, close, editable, focus }) {
  const ref = useRef();
  const header = anchor.current.closest(".shell").querySelector("header");
  const files = Array.from(header.querySelectorAll("input[type=file]")).map(
    (input) => input.nextElementSibling,
  );
  const tools = [
    ...files,
    header.querySelector("[data-topics]"),
    header.querySelector(".visualize"),
  ].filter(Boolean);
  useLayoutEffect(() => {
    const node = ref.current;
    node.querySelector("button:not(:disabled)")?.focus({ preventScroll: true });
    const outside = (e) => {
      if (!node.contains(e.target) && !anchor.current?.contains(e.target))
        close();
    };
    const esc = (e) => {
      if (e.key === "Escape") {
        close();
        anchor.current?.focus({ preventScroll: true });
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", esc);
    };
  }, []);
  return (
    <div
      className="orbit-options"
      style={{ "--tools": tools.length + Number(editable) }}
      role="group"
      aria-label="追加の操作"
      ref={ref}
    >
      {editable && (
        <button
          type="button"
          onClick={() => {
            close();
            focus();
          }}
        >
          <i className="pop-orb input">
            <MessageCircle size={20} />
          </i>
          <span>質問を入力</span>
        </button>
      )}
      {tools.map((button, i) => (
        <button
          type="button"
          key={i}
          disabled={button.disabled}
          onClick={() => {
            close();
            button.click();
          }}
        >
          <i
            className={
              "pop-orb " +
              (button.classList.contains("visualize")
                ? "graph"
                : button.hasAttribute("data-topics")
                  ? "config"
                  : i
                    ? "extra"
                    : "open")
            }
          >
            {button.classList.contains("visualize") ? (
              <ChartNoAxesCombined size={20} />
            ) : button.hasAttribute("data-topics") ? (
              <Settings2 size={20} />
            ) : (
              <FileUp size={20} />
            )}
          </i>
          <span>{button.textContent.trim()}</span>
        </button>
      ))}
    </div>
  );
}

const icons = {
  群間差: ChartColumn,
  欠測: ScanLine,
  分布: ChartSpline,
  要約: FileText,
  関連度: Search,
  注釈: BookOpen,
  根拠: FileSearch,
  不足: CircleDashed,
  構成: GitFork,
  特徴: Layers3,
  注記: MessageSquareText,
  比較: Table2,
  課題: ListChecks,
  読み方: BookOpen,
  内訳: Graph,
  点検: SlidersHorizontal,
  論理: GitFork,
  統計: ChartColumn,
  再現: Layers3,
  編集: PenLine,
  事実: ClipboardCheck,
};
export function LiquidDeck(props) {
  const host = useDock(),
    { status, begin } = useActivity();
  useLayoutEffect(() => {
    if (props.busy) return begin();
  }, [begin, props.busy]);
  if (!host) return null;
  return createPortal(
    <Orbit
      {...props}
      busy={!!props.busy || !!status}
      running={status || props.running}
    />,
    host,
  );
}
function Orbit({
  modes,
  index,
  onChange,
  onRun,
  busy,
  disabled = false,
  running = "解析中…",
  phase = 0,
  title = "解析の種類",
  value,
  onInput,
  onSubmit,
  placeholder = "質問を入力…",
  maxLength = 600,
}) {
  const root = useRef(),
    canvas = useRef(),
    track = useRef(),
    action = useRef(),
    scene = useRef(),
    pointer = useRef(null),
    suppress = useRef(false);
  const [selected, set] = useState(0),
    [options, show] = useState(false),
    [focused, focus] = useState(false);
  const plus = useRef(),
    input = useRef();
  const custom = !!value?.trim(),
    editable = !!onInput;
  useLayoutEffect(() => {
    const el = input.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = el.scrollHeight + "px";
  }, [value, busy]);
  function run() {
    if (busy || disabled) return;
    show(false);
    if (custom) onSubmit();
    else onRun(pos);
  }

  const pos = index ?? selected,
    labels = modes.map((m) => m[0]).join("|");
  useLayoutEffect(() => {
    const s = (scene.current = engine(
      root.current,
      canvas.current,
      track.current,
      action.current,
      pos,
      phase,
    ));
    return () => s.close();
  }, [labels, phase]);
  useLayoutEffect(() => {
    scene.current.select(pos);
    scene.current.pending(!!busy);
  }, [pos, busy, labels]);
  function choose(i) {
    if (busy) return;
    scene.current.select(i);
    if (index === undefined) set(i);
    onChange?.(i);
  }
  function move(e) {
    if (!pointer.current || pointer.current.id !== e.pointerId) return;
    const { left, width } = track.current.getBoundingClientRect();
    if (Math.abs(e.clientX - pointer.current.x) > 3)
      pointer.current.drag = true;
    if (pointer.current.drag)
      scene.current.select(
        clamp(
          ((e.clientX - left) / width) * modes.length - 0.5,
          0,
          modes.length - 1,
        ),
        true,
      );
  }
  function end(e) {
    const start = pointer.current;
    if (!start || start.id !== e.pointerId) return;
    pointer.current = null;
    root.current.classList.remove("dragging");
    if (e.type === "pointercancel" || busy) {
      scene.current.select(pos);
      return;
    }
    if (!start.drag) {
      scene.current.select(pos);
      return;
    }
    const box = track.current.getBoundingClientRect();
    const n = clamp(
      Math.floor(((e.clientX - box.left) / box.width) * modes.length),
      0,
      modes.length - 1,
    );
    suppress.current = true;
    choose(n);
    track.current.querySelectorAll("button")[n]?.focus({ preventScroll: true });
  }
  function keys(e) {
    const n = modes.length;
    const i = {
      ArrowLeft: (pos + n - 1) % n,
      ArrowRight: (pos + 1) % n,
      Home: 0,
      End: n - 1,
    }[e.key];
    if (i === undefined) return;
    e.preventDefault();
    choose(i);
    track.current.querySelectorAll("button")[i]?.focus();
  }
  return (
    <div
      className="liquid-deck"
      ref={root}
      data-working={!!busy}
      aria-busy={!!busy}
    >
      <div
        className="orbit-bar"
        ref={action}
        onBlur={(event) => {
          if (
            event.relatedTarget &&
            !event.currentTarget.contains(event.relatedTarget)
          )
            show(false);
        }}
      >
        <canvas aria-hidden="true" ref={canvas} />
        <button
          className="orbit-plus"
          type="button"
          disabled={!!busy}
          aria-label="追加の操作"
          title="追加の操作"
          aria-expanded={options}
          ref={plus}
          onClick={() => show((open) => !open)}
        >
          <Plus size={23} />
        </button>
        {options && (
          <Extras
            anchor={plus}
            close={() => show(false)}
            editable={editable}
            focus={() => input.current?.focus()}
          />
        )}
        {busy ? (
          <span className="orbit-label" role="status">
            {running}
            <canvas
              className="orbit-wave"
              aria-hidden="true"
              width="156"
              height="72"
              data-shape={
                /読|取得|取り込/.test(running)
                  ? "read"
                  : /図|書き出/.test(running)
                    ? "plot"
                    : "ai"
              }
            />
          </span>
        ) : editable ? (
          <textarea
            className="orbit-input"
            rows={1}
            maxLength={maxLength}
            ref={input}
            aria-label="質問を入力"
            title="質問を入力、Enterで送信。Shift＋Enterで改行"
            value={value}
            placeholder={focused ? placeholder : modes[pos][1]}
            onChange={(e) => onInput(e.target.value)}
            onFocus={() => focus(true)}
            onBlur={() => focus(false)}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing &&
                e.keyCode !== 229
              ) {
                e.preventDefault();
                if (custom) run();
              }
            }}
          />
        ) : (
          <button
            className="orbit-label"
            type="button"
            disabled={disabled}
            onClick={run}
          >
            {modes[pos][1]}
          </button>
        )}
        <button
          className="liquid-run"
          type="button"
          aria-label={busy ? running : custom ? "質問を送信" : modes[pos][1]}
          title={busy ? running : custom ? "質問を送信" : modes[pos][1]}
          disabled={!!busy || disabled}
          onClick={run}
        >
          {busy ? (
            <LoaderCircle size={20} className="spin" />
          ) : (
            <ArrowUp size={23} />
          )}
        </button>
      </div>
      <div
        className="liquid-track"
        data-slots={modes.length}
        ref={track}
        role="radiogroup"
        aria-label={title}
        style={{ "--slots": modes.length }}
        onPointerDown={(e) => {
          if (busy || e.button !== 0 || !e.isPrimary) return;
          suppress.current = false;
          pointer.current = { id: e.pointerId, x: e.clientX, drag: false };
          e.currentTarget.closest(".liquid-deck").classList.add("dragging");
          e.target.setPointerCapture?.(e.pointerId);
        }}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        onLostPointerCapture={(e) => {
          if (pointer.current?.id === e.pointerId) {
            pointer.current = null;
            root.current.classList.remove("dragging");
            scene.current.select(pos);
          }
        }}
        onKeyDown={keys}
      >
        <div className="studio-lens glass-slide" aria-hidden="true" />
        {modes.map(([s, label], i) => (
          <button
            type="button"
            role="radio"
            aria-checked={pos === i}
            title={label}
            tabIndex={pos === i ? 0 : -1}
            key={s}
            disabled={!!busy}
            onClick={(e) => {
              if (!suppress.current || e.detail === 0) choose(i);
              suppress.current = false;
            }}
          >
            {React.createElement(icons[s] || FileText, {
              size: 18,
              "aria-hidden": true,
            })}
            <span>{s}</span>
          </button>
        ))}
      </div>
      {custom && !busy && (
        <small className="orbit-draft">入力した質問を送信します</small>
      )}
    </div>
  );
}
