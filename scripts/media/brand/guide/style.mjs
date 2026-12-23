// The style of the guide. One sheet is 1600x1000, the size of a page of the PDF;
// on a narrow window the sheets grow and their columns go under each other.
import { HEX } from '../drawing/colours.mjs';

export const STYLE = `
*{margin:0;box-sizing:border-box}
html{background:${HEX.chart};-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{font:400 22px/1.45 Grotesk,sans-serif;color:${HEX.ink}}
.sheet{width:1600px;height:1000px;margin:0 auto;padding:80px;background:${HEX.paper};position:relative;overflow:hidden;break-after:page;display:flex;flex-direction:column;gap:36px}
.sheet:last-child{break-after:auto}
.night{background:${HEX.night};color:${HEX.paper}}
h1{font-size:112px;line-height:1.02;letter-spacing:-.02em}
h2{font-size:56px;line-height:1.08;letter-spacing:-.015em}
h3{font-size:24px;line-height:1.3}
p{max-width:44em}
.quiet{color:${HEX.muted}}.night .quiet{color:${HEX.nightMuted}}
code{font:400 .88em Mono,monospace}
img{display:block;max-width:100%}
.row{display:grid;grid-template-columns:repeat(var(--n,3),minmax(0,1fr));gap:28px}
.grow{flex:1;min-height:0}
.box{display:grid;place-items:center;padding:36px;background:#fff}
.box,.wall img{outline:2px solid ${HEX.chartLine};outline-offset:-2px}
.box.dark{background:${HEX.night}}.box.red{background:${HEX.red}}.box.chart{background:${HEX.chart}}
figure{display:flex;flex-direction:column;gap:10px;font-size:18px;line-height:1.35}
figcaption{color:${HEX.muted}}.night figcaption{color:${HEX.nightMuted}}
table{border-collapse:collapse;width:100%;font-size:20px;line-height:1.35}
td,th{text-align:left;padding:11px 20px 11px 0;border-bottom:2px solid ${HEX.chartLine};vertical-align:top}
.night td{border-color:${HEX.nightLine};font-size:26px;padding-block:16px}
.cover{padding:0;display:block}
.cover img{width:100%;height:100%;object-fit:cover}
.cover div{position:absolute;left:0;bottom:0;padding:56px 72px;background:${HEX.night};color:${HEX.paper}}
.wall{display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start;align-content:flex-start}
@page{size:1600px 1000px;margin:0}
@media screen and (max-width:1599px){.sheet{width:auto;height:auto;padding:5vw}.cover{aspect-ratio:16/10;padding:0}.grow{flex:none}h1{font-size:9vw}}
@media screen and (max-width:900px){.row{grid-template-columns:1fr}h2{font-size:36px}body{font-size:18px}.sheet{overflow-x:auto}}
`;
