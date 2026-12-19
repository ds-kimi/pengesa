// Wraps a frame body in the page shared by every frame: fonts, colours, the
// caption with its step number, the mark in the corner.
import { INK, markPath, PAPER, RED } from '../brand/mark.mjs';

function css(fonts, l) {
  return `${fonts}*{margin:0;box-sizing:border-box}
body{width:${l.width}px;height:${l.height}px;background:${INK};color:${PAPER};font-family:Grotesk;padding:${l.pad}px;display:flex;flex-direction:column;gap:${l.pad * 0.6}px;overflow:hidden}
header{display:flex;align-items:center;gap:${l.caption * 0.5}px;font-size:${l.caption}px;font-weight:700;line-height:1.15}
header b{background:${RED};min-width:${l.caption * 1.4}px;height:${l.caption * 1.4}px;display:grid;place-items:center;border-radius:6px;flex:none}
header svg{margin-left:auto;flex:none}
.term{background:#0B0B0B;border:1px solid #2C2C2C;border-radius:10px;flex:1;overflow:hidden;min-height:0}
.bar{height:${l.mono * 1.6}px;display:flex;gap:8px;align-items:center;padding:0 14px;border-bottom:1px solid #222}
.bar i{width:12px;height:12px;border-radius:50%;background:#333}
pre{font-family:Mono;font-size:${l.mono}px;line-height:1.45;padding:${l.mono * 0.8}px;white-space:pre-wrap;overflow-wrap:anywhere;color:#D8D8D2}
.prompt{color:${RED};font-weight:700}
.cursor{display:inline-block;width:.6em;height:1.1em;background:${PAPER};vertical-align:text-bottom}
mark.leak{background:${RED};color:#fff}mark.ok{background:#1F7A3A;color:#fff}
.log{font-family:Mono;font-size:${l.log}px;line-height:1.5;color:#A8A8A2;border:1px solid #2C2C2C;border-radius:10px;padding:${l.log * 0.7}px ${l.log}px;flex:none}
.log h2{font:700 ${l.log * 0.8}px Grotesk;text-transform:uppercase;letter-spacing:.08em;color:#77776F;margin-bottom:4px}
.log div{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.shot{flex:1;min-height:0;border-radius:10px;overflow:hidden;background:#F6F6F2;display:flex;justify-content:center}
.shot img{width:100%;height:100%;object-fit:cover;object-position:top}`;
}

/** One frame: `step` (a number or ''), the caption and the body HTML. */
export function framePage(fonts, layout, { step, caption, body }) {
  const mark = `<svg viewBox="0 0 64 64" width="${layout.caption * 1.3}" height="${layout.caption * 1.3}">${markPath(RED)}</svg>`;
  const number = step ? `<b>${step}</b>` : '';
  return `<!doctype html><style>${css(fonts, layout)}</style><header>${number}<span>${caption}</span>${mark}</header>${body}`;
}
