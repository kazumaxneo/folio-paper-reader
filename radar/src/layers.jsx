import React, { useLayoutEffect, useRef } from "react";

const calm = () =>
  document.documentElement.dataset.motion === "off" ||
  matchMedia("(prefers-reduced-motion:reduce)").matches;

// Interpolate from the control that was used, including keyboard activation.
// Animate the dialog, never a clone of the user's document or a raster of the chart.
export function useLayer(ref, origin, exit) {
  const target = useRef(),
    closing = useRef(false),
    anim = useRef();
  useLayoutEffect(() => {
    const el = ref.current;
    target.current = origin || document.activeElement;
    el.showModal();
    const from = target.current?.getBoundingClientRect();
    if (from?.width && !calm() && el.animate) {
      const b = el.getBoundingClientRect();
      const x = from.left + from.width / 2 - b.left - b.width / 2;
      const y = from.top + from.height / 2 - b.top - b.height / 2;
      const frames = [
        {
          transform:
            "translate(" + x * 0.68 + "px," + y * 0.68 + "px) scale(.36)",
          opacity: 0.09,
          borderRadius: "var(--radius-24)",
        },
        { transform: "translate(0,0) scale(1)", opacity: 1 },
      ];
      const fx = el.animate(frames, {
        duration: 385,
        easing: "cubic-bezier(.18,.84,.21,1)",
      });
      anim.current = fx;
    }
    return () => {
      anim.current?.cancel();
      el.close();
      if (target.current?.isConnected)
        target.current.focus?.({ preventScroll: true });
    };
  }, []);
  return function close(e) {
    e?.preventDefault?.();
    const el = ref.current;
    if (closing.current || !el) return;
    closing.current = true;
    const from = target.current?.getBoundingClientRect();
    if (!from?.width || calm() || !el.animate) {
      exit();
      return;
    }
    const b = el.getBoundingClientRect();
    anim.current?.cancel();
    const x = from.left + from.width / 2 - b.left - b.width / 2;
    const y = from.top + from.height / 2 - b.top - b.height / 2;
    const fx = el.animate(
      [
        { opacity: 1, transform: "none" },
        {
          opacity: 0,
          transform:
            "translate(" + x * 0.38 + "px," + y * 0.38 + "px) scale(.64)",
        },
      ],
      { duration: 194, easing: "cubic-bezier(.42,0,.44,1)", fill: "forwards" },
    );
    anim.current = fx;
    el.dataset.exiting = "";
    fx.finished
      .then(() => {
        if (el.isConnected) exit();
      })
      .catch(() => {
        if (el.isConnected) exit();
      });
  };
}

export function FolderMark() {
  return (
    <i className="folder-mark" aria-hidden="true">
      <i />
      <i />
      <i />
      <b />
    </i>
  );
}

export function SheetStack({ items, current, select }) {
  return (
    <div className="sheet-stack" role="group" aria-label="図解の見本">
      {items.map(([key, [name]], i) => (
        <button
          key={key}
          type="button"
          aria-label={name + " の図解に移動"}
          title={name}
          aria-pressed={current === i}
          onClick={() => select(i)}
        >
          <i
            aria-hidden="true"
            style={{
              backgroundImage: "url(/sample-" + key + ".webp)",
              "--offset": i - current,
            }}
          />
        </button>
      ))}
    </div>
  );
}
