// The whole stylesheet, served inline under the page's nonce. No external
// fonts or assets: the dashboard works offline and loads nothing from outside.
export const STYLE = `
:root{color-scheme:light dark;--bg:#f6f6f3;--fg:#1d1d1b;--muted:#6b6b66;--line:#deded8;--card:#fff;
--block:#c2361f;--would:#b86e00;--flag:#4a5d7e;--error:#7a4bb0;--mono:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
@media (prefers-color-scheme:dark){:root{--bg:#141413;--fg:#ecece6;--muted:#9a9a92;--line:#2c2c29;--card:#1c1c1a;
--block:#ff6a4d;--would:#f0a030;--flag:#8fa6cc;--error:#b48ae6}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:14px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif}
header{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:baseline;padding:16px 24px;border-bottom:1px solid var(--line)}
header h1{font-size:16px;margin:0;letter-spacing:.02em}header .muted{flex:1}
.live{font-size:12px;color:var(--muted)}.live.on::before{content:"";display:inline-block;width:7px;height:7px;border-radius:50%;background:#3a9a52;margin-right:6px}
main{padding:16px 24px 48px;max-width:1200px;margin:0 auto}
.muted{color:var(--muted)}code,pre{font-family:var(--mono);font-size:12.5px}
a{color:inherit}
.filters{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 12px}.filters a{padding:2px 8px;border:1px solid var(--line);border-radius:12px;text-decoration:none}
.cards{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;margin-bottom:16px}
.card{display:flex;flex-direction:column;padding:10px 12px;background:var(--card);border:1px solid var(--line);border-radius:6px;text-decoration:none}
.card .n{font-size:22px;font-variant-numeric:tabular-nums}.card.block .n{color:var(--block)}.card.would .n{color:var(--would)}.card.error .n{color:var(--error)}
.grid{display:grid;grid-template-columns:2fr 1fr 1fr;gap:16px;margin-bottom:20px;align-items:start}
.activity{margin:0;background:var(--card);border:1px solid var(--line);border-radius:6px;padding:12px}
.activity svg{width:100%;height:72px;fill:var(--flag)}.activity figcaption{display:flex;justify-content:space-between;font-size:11px;color:var(--muted)}
.top{background:var(--card);border:1px solid var(--line);border-radius:6px;padding:12px}
.top h2,.timeline h2{font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);margin:0 0 8px}
.top ol{list-style:none;margin:0;padding:0}.top li a{display:flex;justify-content:space-between;gap:8px;padding:3px 0;text-decoration:none}
.top li code{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.routes{margin-bottom:12px;overflow-x:auto}.routes table{width:100%;border-collapse:collapse;font-size:12px}.routes th{text-align:left;color:var(--muted);font-weight:normal}.routes td,.routes th{padding:3px 8px 3px 0;vertical-align:top}
.event{background:var(--card);border:1px solid var(--line);border-left:3px solid var(--flag);border-radius:4px;margin-bottom:4px}
.event.block{border-left-color:var(--block)}.event.would{border-left-color:var(--would)}.event.error{border-left-color:var(--error)}
summary{display:grid;grid-template-columns:110px 90px minmax(0,1fr) minmax(0,220px) 130px;gap:12px;padding:7px 10px;cursor:pointer;align-items:baseline}
summary>*{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}summary time,summary .ip{font-family:var(--mono);font-size:12px;color:var(--muted)}
.badge{font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:var(--flag)}.block .badge{color:var(--block)}.would .badge{color:var(--would)}.error .badge{color:var(--error)}
.detail{padding:4px 14px 12px;border-top:1px solid var(--line)}.finding{margin:8px 0}.finding p{margin:2px 0}
.tag{font-size:11px;border:1px solid var(--line);border-radius:3px;padding:0 4px}
pre{background:var(--bg);padding:8px;border-radius:4px;white-space:pre-wrap;word-break:break-all;margin:6px 0}
.allow button{font:inherit;padding:3px 10px;border:1px solid var(--line);border-radius:4px;background:var(--bg);color:var(--fg);cursor:pointer}
.empty{padding:40px;text-align:center;color:var(--muted);border:1px dashed var(--line);border-radius:6px}
@media (max-width:800px){.cards{grid-template-columns:repeat(2,1fr)}.grid{grid-template-columns:1fr}summary{grid-template-columns:1fr}}
`;
