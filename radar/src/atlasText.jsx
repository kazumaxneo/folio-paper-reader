import React from "react";
const ink = "#152f42";
export const face = "Arial, Meiryo, sans-serif",
  ctx = document.createElement("canvas").getContext("2d");
export function fit(s, maxWidth, size, maxLines = 1, bold = false) {
  ctx.font = (bold ? "bold " : "") + size + "px " + face;
  let lines = [],
    row = "";
  for (let ch of [...String(s ?? "—").replace(/\s+/g, " ")]) {
    if (ctx.measureText(row + ch).width > maxWidth) {
      if (lines.length === maxLines - 1) {
        lines.push(row.slice(0, -2) + "…");
        return lines;
      }
      const at = row.lastIndexOf(" ");
      if (at > row.length * 0.65) {
        lines.push(row.slice(0, at));
        row = row.slice(at + 1);
      } else {
        lines.push(row);
        row = "";
      }
    }
    row += ch;
  }
  return lines.concat(row);
}
export function Txt({
  x = 60,
  y,
  size = 18,
  width = 470,
  lines = 1,
  bold = false,
  color = ink,
  children,
}) {
  return (
    <text
      x={x}
      y={y}
      fontSize={size}
      fontWeight={bold ? 700 : 400}
      fill={color}
    >
      {fit(children, width, size, lines, bold).map((s, i) => (
        <tspan x={x} dy={i ? size * 1.45 : 0} key={i}>
          {s}
        </tspan>
      ))}
    </text>
  );
}
