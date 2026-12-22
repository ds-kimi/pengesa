// The whole stylesheet, served inline under the page's nonce. No external
// fonts or assets: the dashboard works offline and loads nothing from outside.
// Paper, ink and red are the brand colours; every text colour keeps 4.5:1 on
// both the page and the card background, in light and dark.
export const STYLE = `
:root{color-scheme:light dark;--bg:#fafaf7;--fg:#141414;--muted:#6b6b66;--line:#deded8;--card:#fff;--hover:#f2f2ee;
--block:#c8161d;--would:#8a5400;--flag:#4a5d7e;--error:#5c5c56;--ok:#2f7d44;--mono:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
@media (prefers-color-scheme:dark){:root{--bg:#141414;--fg:#ecece6;--muted:#9a9a92;--line:#33332f;--card:#1c1c1a;--hover:#262624;
--block:#ff6a4d;--would:#f0a030;--flag:#8fa6cc;--error:#b8b8b0;--ok:#5cc27a}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
header{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:baseline;padding:16px 24px;border-bottom:1px solid var(--line)}
header h1{font-size:16px;margin:0}header .muted{flex:1}
.live{font-size:13px;color:var(--muted)}.live.on::before{content:"";display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--ok);margin-right:8px}
main{padding:16px 24px 48px;max-width:1200px;margin:0 auto}
.muted{color:var(--muted)}code,pre{font-family:var(--mono);font-size:13px}
a{color:inherit}
a,summary,button{border-radius:4px}
:focus-visible{outline:2px solid var(--fg);outline-offset:2px}
.filters{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 12px}.filters a{padding:4px 12px;border:1px solid var(--line);border-radius:12px;text-decoration:none;background:var(--card)}
.filters a:hover,.card:hover,.top li a:hover,summary:hover,.allow button:hover{background:var(--hover)}
.filters a:active,.card:active,.top li a:active,summary:active,.allow button:active{background:var(--hover);box-shadow:inset 0 0 0 1px var(--muted)}
.cards{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;margin-bottom:16px}
.card{display:flex;flex-direction:column;padding:12px;background:var(--card);border:1px solid var(--line);border-radius:6px;text-decoration:none}
.card .n{font-size:24px;line-height:1.2;font-variant-numeric:tabular-nums}.card.block .n{color:var(--block)}.card.would .n{color:var(--would)}.card.error .n{color:var(--error)}
.grid{display:grid;grid-template-columns:2fr 1fr 1fr;gap:16px;margin-bottom:20px;align-items:start}
.activity{margin:0;background:var(--card);border:1px solid var(--line);border-radius:6px;padding:12px}
.activity svg{width:100%;height:72px;fill:var(--flag)}.activity figcaption{display:flex;justify-content:space-between;font-size:12px;color:var(--muted);font-variant-numeric:tabular-nums}
.top{background:var(--card);border:1px solid var(--line);border-radius:6px;padding:12px}
.top h2{font-size:15px;font-weight:600;margin:0 0 8px}
.top ol{list-style:none;margin:0 -4px;padding:0}.top li a{display:flex;justify-content:space-between;gap:8px;padding:4px;text-decoration:none}
.top li span{font-variant-numeric:tabular-nums}.top li code{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.routes{margin-bottom:12px;overflow-x:auto}.routes table{width:100%;min-width:640px;border-collapse:collapse;font-size:13px}
.routes th{text-align:left;color:var(--muted);font-weight:normal}.routes td,.routes th{padding:4px 8px 4px 0;vertical-align:top}
.routes .num{text-align:right;padding-right:24px;font-variant-numeric:tabular-nums}
.event{background:var(--card);border:1px solid var(--line);border-left:4px solid var(--flag);border-radius:4px;margin-bottom:4px}
.event.block{border-left-color:var(--block)}.event.would{border-left-color:var(--would)}.event.error{border-left-color:var(--error)}
summary{display:grid;grid-template-columns:112px 96px minmax(0,1fr) minmax(0,220px) 128px;gap:12px;padding:8px 12px;cursor:pointer;align-items:baseline}
summary>*{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}summary time,summary .ip{font-family:var(--mono);font-size:13px;color:var(--muted)}
.badge{font-size:13px;font-weight:600;color:var(--flag)}.block .badge{color:var(--block)}.would .badge{color:var(--would)}.error .badge{color:var(--error)}
.detail{padding:4px 16px 12px;border-top:1px solid var(--line)}.finding{margin:8px 0}.finding p{margin:4px 0}
.tag{font-size:12px;border:1px solid var(--line);border-radius:4px;padding:0 4px}
pre{background:var(--bg);padding:8px;border-radius:4px;white-space:pre-wrap;word-break:break-all;margin:8px 0}
.allow button{font:inherit;padding:4px 12px;border:1px solid var(--line);background:var(--bg);color:var(--fg);cursor:pointer}
.allow button:disabled{color:var(--muted);cursor:default;background:var(--bg)}
.notice{margin:0 0 16px;padding:8px 12px;background:var(--card);border:1px solid var(--line);border-left:4px solid var(--would);border-radius:4px}
.empty{padding:40px 16px;text-align:center;color:var(--muted);border:1px dashed var(--line);border-radius:6px}
.empty a{color:var(--fg)}
@media (max-width:800px){main,header{padding-left:16px;padding-right:16px}.cards{grid-template-columns:repeat(2,1fr)}.grid{grid-template-columns:1fr}
summary{grid-template-columns:128px minmax(0,1fr);gap:4px 12px}summary .req{grid-column:1/-1}}
`;
