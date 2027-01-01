// Adapted from the supplied GlowOrbit.html. Distance to the capsule and
// length along its perimeter are cached once, at the actual control size.
// A shared spectral lookup keeps the moving light inexpensive on small screens.
const N = 2048,
  mask = N - 1,
  depth = 192;
let spectrum;
function colors() {
  const stops = [
    [0, 14, 19, 52],
    [0.075, 34, 24, 83],
    [0.17, 116, 70, 254],
    [0.265, 255, 65, 162],
    [0.32, 255, 148, 44],
    [0.36, 126, 231, 104],
    [0.405, 25, 225, 240],
    [0.486, 40, 132, 254],
    [0.585, 119, 209, 255],
    [0.69, 35, 83, 217],
    [0.8, 42, 34, 106],
    [0.91, 21, 23, 54],
    [1, 14, 19, 52],
  ];
  const pixels = new Uint32Array(N * depth);
  for (let k = 0; k < depth; k++) {
    const d = (k - 96) / 96;
    let j = 1;
    for (let i = 0; i < N; i++) {
      const u = i / N;
      while (stops[j][0] < u) j++;
      const a = stops[j - 1],
        b = stops[j],
        t = (u - a[0]) / (b[0] - a[0]);
      const peak = Math.exp(-(((u - 0.56) / 0.08) ** 2));
      const width = 0.145 + 0.47 * Math.exp(-(((u - 0.398) / 0.145) ** 2));
      const z = d / (d < 0 ? width * 0.61 : width);
      const glow =
        0.79 * Math.exp(-2.7 * z * z) + 0.18 * Math.exp(-0.84 * z * z);
      const core = Math.exp(-((d / 0.052) ** 2));
      const strength = 0.12 + 0.88 * Math.exp(-(((u - 0.404) / 0.302) ** 4));
      // Transparent falloff allows the same ribbon to cross a light pane.
      const opacity =
        (d < 0 ? 0.37 * glow + 0.83 * core : 0.74 * glow + 0.63 * core) *
        strength;
      const channel = (c) =>
        Math.min(
          255,
          Math.round(
            (a[c] + (b[c] - a[c]) * t) * (1 + 0.17 * core) +
              core * (24 + peak * 54),
          ),
        );
      pixels[k * N + i] =
        (Math.round(255 * Math.min(1, opacity)) << 24) |
        (channel(3) << 16) |
        (channel(2) << 8) |
        channel(1);
    }
  }
  return pixels;
}
export function makeSurface(canvas) {
  const ctx = canvas.getContext("2d", { alpha: true });
  if (!ctx) return null;
  const tex = (spectrum ??= colors());
  let frame, buffer, map;
  const layers = new Uint32Array(depth);
  return {
    size(width, height, radius) {
      const scale = Math.min(
        2,
        Math.max(1.5, devicePixelRatio || 1),
        1400 / width,
      );
      const w = Math.round(width * scale),
        h = Math.round(height * scale);
      if (frame && w === canvas.width && h === canvas.height) return;
      canvas.width = w;
      canvas.height = h;
      frame = ctx.createImageData(w, h);
      buffer = new Uint32Array(frame.data.buffer);
      map = new Uint32Array(w * h);
      const r = radius * scale,
        half = Math.max(0.01, w / 2 - (h / 2 - r) - r),
        straight = 2 * half,
        arc = Math.PI * r,
        length = 2 * (straight + arc);
      for (let y = 0, p = 0; y < h; y++)
        for (let x = 0; x < w; x++, p++) {
          const X = x + 0.5 - w / 2,
            Y = y + 0.5 - h / 2,
            dx = Math.max(0, Math.abs(X) - half);
          const d = Math.hypot(dx, Y) / r - 1;
          if (d > 0.98 || d < -0.96) {
            map[p] = -1;
            continue;
          }
          let s = Y < 0 ? X + half : straight + arc + half - X;
          if (dx > 0)
            s =
              X > 0
                ? straight + r * Math.atan2(dx, -Y)
                : 2 * straight + arc + r * Math.atan2(dx, Y);
          const u =
            s / length +
            0.115 * d +
            0.021 * Math.sin((s / length) * 4 * Math.PI) * d;
          map[p] = Math.round(96 + d * 96) * N + (Math.floor(u * N) & mask);
        }
    },
    draw(t, level) {
      if (!map) return;
      const shift = Math.floor((t / 5.6 - 0.235) * N);
      // Narrow prismatic rim at rest, wider and brighter on real work.
      const width = 0.51 + 0.65 * level;
      for (let i = 0; i < depth; i++) {
        const d = Math.round(96 + (i - 96) / width);
        layers[i] = Math.max(0, Math.min(depth - 1, d)) * N;
      }
      for (let p = 0; p < map.length; p++) {
        const m = map[p];
        buffer[p] =
          m === 0xffffffff ? 0 : tex[layers[m >>> 11] | ((m - shift) & mask)];
      }
      ctx.putImageData(frame, 0, 0);
    },
    close() {
      map = frame = buffer = null;
    },
  };
}

// A small projection of the particle study supplied in Forma.html. This
// morph only runs while a real job is active, sharing the ribbon's clock.
export function particleCloud(canvas) {
  const ctx = canvas?.getContext("2d");
  if (!ctx) return null;
  const points = Array.from({ length: 248 }, (_, i) => ({
    phase: i * 2.39996323,
    u: (2 * (i + 0.5)) / 248 - 1,
    x: 78,
    y: 36,
    size: i % 13 ? 1.85 : 3.3,
  }));
  let start;
  return (t, dt, still) => {
    start ??= t;
    const elapsed = (t - start) * 0.39,
      clock = elapsed * 0.98;
    const follow = still ? 1 : 1 - Math.exp(-dt * 8);
    const task = canvas.dataset.shape;
    const mix =
      task === "read"
        ? 1
        : task === "plot"
          ? 0
          : Math.pow(0.5 - 0.5 * Math.cos(1.75 * clock), 2);
    ctx.clearRect(0, 0, 156, 72);
    for (const p of points) {
      const a = p.phase + clock * 1.7,
        u = p.u,
        r = 30 * Math.sqrt(1 - u * u);
      const z = Math.sin(a),
        star = 24 + 6 * Math.cos(5 * a + clock * 3);
      const x0 = task === "plot" ? star * Math.cos(a) : r * Math.cos(a);
      const y0 = task === "plot" ? star * Math.sin(a) : u * 30;
      const x1 = u * 64,
        y1 = 16 * Math.sin(8 * u - clock * 4) + 10 * z;
      p.x += (78 + x0 * (1 - mix) + x1 * mix - p.x) * follow;
      p.y += (36 + y0 * (1 - mix) + y1 * mix - p.y) * follow;
      ctx.globalAlpha = 0.26 + 0.7 * (0.5 + 0.5 * z);
      ctx.fillStyle = u < -0.3 ? "#d9c5ff" : u > 0.3 ? "#7fe3ff" : "#f7faff";
      ctx.fillRect(p.x, p.y, p.size, p.size);
    }
  };
}
