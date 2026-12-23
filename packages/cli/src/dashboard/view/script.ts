// The page's only script, served inline under its nonce. It re-renders the
// main area when the server says events arrived (server-sent events), keeps
// open rows open, and copies allow snippets. Markup comes from the server,
// already escaped; the script never builds HTML from event data.
export const SCRIPT = `
const main = document.querySelector('main');
const live = document.querySelector('.live');
let waiting = false;
let asked = 0;
let shown = 0;
// A failed update keeps the rows on screen and says so; the next event retries.
async function refresh() {
  // Before the request: an event that arrives during it is not in its answer.
  waiting = false;
  const turn = ++asked;
  const query = new URLSearchParams(location.search);
  query.set('fragment', '1');
  try {
    const res = await fetch('/?' + query.toString());
    if (!res.ok) throw new Error(String(res.status));
    const text = await res.text();
    if (turn < shown) return;
    shown = turn;
    const open = [...document.querySelectorAll('details[open]')].map((d) => d.id);
    main.innerHTML = text;
    for (const id of open) document.getElementById(id)?.setAttribute('open', '');
    if (source.readyState === 1) live.textContent = 'live';
  } catch {
    live.textContent = 'update failed, retrying on the next event';
  }
}
function changed() {
  if (waiting) return;
  waiting = true;
  setTimeout(refresh, 250);
}
const source = new EventSource('/live');
// Events that came while the page was not connected were announced to nobody.
source.onopen = () => { live.classList.add('on'); live.textContent = 'live'; changed(); };
source.onerror = () => { live.classList.remove('on'); live.textContent = 'reconnecting'; };
source.onmessage = changed;
document.addEventListener('click', (e) => {
  const button = e.target.closest('[data-copy]');
  if (!button) return;
  button.disabled = true;
  const done = (text) => {
    button.textContent = text;
    setTimeout(() => { button.textContent = 'Copy'; button.disabled = false; }, 1500);
  };
  navigator.clipboard.writeText(button.dataset.copy).then(
    () => done('Copied'),
    () => done('Copy failed, select the text'),
  );
});
`;
