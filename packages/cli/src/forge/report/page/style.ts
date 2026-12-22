// Served inside the page: nothing is loaded from outside. Paper, ink and red
// are the brand colours. The four state colours pass the checks for colour
// blindness between neighbours on both backgrounds, and each has its name and
// number next to it.
export const STYLE = `
:root{color-scheme:light dark;--bg:#fafaf7;--fg:#141414;--muted:#6b6b66;--line:#deded8;--card:#fff;--brand:#c8161d;
--watched:#2f9e77;--check:#b98a1a;--none:#2a6fbb;--job:#8a8a84;--open:#c8161d;--bad:#c8161d;--mono:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
@media screen and (prefers-color-scheme:dark){:root{--bg:#141414;--fg:#ecece6;--muted:#9a9a92;--line:#33332f;--card:#1c1c1a;--brand:#e5484d;
--watched:#2a9a72;--check:#c79320;--none:#3f86d6;--job:#7c7c76;--open:#d8363c;--bad:#ff7a70}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif}
main,header,footer{max-width:960px;margin:0 auto;padding:0 24px}
header{padding-top:40px}
.brand{display:flex;align-items:center;gap:8px;font-weight:700;margin:0 0 32px}.brand svg{width:24px;height:24px;fill:var(--brand)}
h1{font-size:32px;line-height:1.2;letter-spacing:-.01em;margin:0 0 4px;overflow-wrap:anywhere}
h2{font-size:20px;line-height:1.3;margin:48px 0 12px}
p{margin:0 0 12px;max-width:68ch}.muted,figcaption{color:var(--muted);font-size:14px}
.lead{font-size:20px;line-height:1.45;margin:32px 0 20px}
.private{border:1px solid var(--bad);border-radius:6px;padding:12px 16px;margin:24px 0 0;max-width:none}
figure{margin:0 0 16px}
.bar{display:block;width:100%;height:28px;margin-bottom:16px}
.s-watched{fill:var(--watched);background:var(--watched)}.s-check{fill:var(--check);background:var(--check)}.s-none{fill:var(--none);background:var(--none)}
.s-job{fill:var(--job);background:var(--job)}.s-open{fill:var(--open);background:var(--open)}
.key{print-color-adjust:exact;-webkit-print-color-adjust:exact;display:inline-block;width:12px;height:12px;border-radius:3px;margin:0 10px 0 -22px}td:has(.key){padding-left:22px}
.wide{overflow-x:auto;margin-bottom:12px}
table{width:100%;border-collapse:collapse;font-size:15px}
th{text-align:left;font-weight:500;color:var(--muted);font-size:14px}
td,th{padding:9px 20px 9px 0;border-bottom:1px solid var(--line);vertical-align:top}td:last-child,th:last-child{padding-right:0}
.num{text-align:right;font-variant-numeric:tabular-nums}
.zero{color:var(--muted)}
code{font-family:var(--mono);font-size:14px;overflow-wrap:anywhere}
.why{display:block;color:var(--muted);font-size:14px}
.bad{color:var(--bad);font-weight:600}
ul{margin:0;padding-left:20px;max-width:68ch}li{margin-bottom:6px}
footer{margin-top:56px;padding-top:16px;padding-bottom:40px;color:var(--muted);font-size:14px}
a{color:inherit}
@media (max-width:640px){main,header,footer{padding-left:16px;padding-right:16px}h1{font-size:26px}.detectors{min-width:560px}}
@media print{body{background:#fff}h2{break-after:avoid}tr{break-inside:avoid}}
`;
