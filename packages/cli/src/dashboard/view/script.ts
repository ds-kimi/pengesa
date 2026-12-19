// The page's only script, served inline under its nonce. It re-renders the
// main area when the server says events arrived (server-sent events), keeps
// open rows open, and copies allow snippets. Markup comes from the server,
// already escaped; the script never builds HTML from event data.
export const SCRIPT = `
const main = document.querySelector('main');
const live = document.querySelector('.live');
let waiting = false;
async function refresh() {
  const open = [...document.querySelectorAll('details[open]')].map((d) => d.id);
  const query = new URLSearchParams(location.search);
  query.set('fragment', '1');
  const res = await fetch('/?' + query.toString());
  if (res.ok) main.innerHTML = await res.text();
  for (const id of open) document.getElementById(id)?.setAttribute('open', '');
  waiting = false;
}
const source = new EventSource('/live');
source.onopen = () => { live.classList.add('on'); live.textContent = 'live'; };
source.onerror = () => { live.classList.remove('on'); live.textContent = 'reconnecting'; };
source.onmessage = () => {
  if (waiting) return;
  waiting = true;
  setTimeout(refresh, 250);
};
document.addEventListener('click', (e) => {
  const button = e.target.closest('[data-copy]');
  if (!button) return;
  navigator.clipboard.writeText(button.dataset.copy).then(() => {
    button.textContent = 'Copied';
    setTimeout(() => { button.textContent = 'Copy'; }, 1500);
  });
});
`;
