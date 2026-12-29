// This small part stays while the rest is updated. A real reload would make the browser leave full
// screen and turn upright until the next tap, so new versions are swapped in without one.
const RETRY_MS = 3000;
let running;
let style;

async function use(version) {
  const { start } = await import(`/deck.js?v=${version}`);
  const next = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: `/deck.css?v=${version}` });
  await new Promise((resolve, reject) => {
    next.onload = resolve;
    next.onerror = reject;
    document.head.append(next);
  });
  running?.stop();
  style?.remove();
  style = next;
  running = start({ version, update: (newer) => use(newer).catch(() => setTimeout(update, RETRY_MS)) });
}

async function update() {
  try {
    const response = await fetch('/version');
    await use(await response.text());
  } catch {
    setTimeout(update, RETRY_MS);
  }
}
update();
