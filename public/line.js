// A line of text that can be too long for its space, such as the name of a song. Two choices in the app
// on the PC say what happens then: `names` is 'shrink' or 'keep', for its size, and `rest` is 'wrap',
// 'run' or 'cut', for what still doesn't fit. In its style sheet, the font size of such a line is
// multiplied by --shrink. The rest of its looks is in tiles.css, under .line.
const SMALLEST = 11; // pixels, still readable from a chair
const ONE_LINE = 0.75; // how much smaller it may get before a second line is better
const SPEED = 45; // pixels per second, when it runs
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

// `space` is the element around it, which has a size of its own. `wraps` is false where a second line
// has no place.
export function makeLine(element, { space, wraps = true }) {
  let now = { text: '' };
  element.classList.add('line');
  // scrollWidth is rounded, and less than a pixel too much already ends in "…".
  const all = document.createRange();
  function tooWide() {
    all.selectNodeContents(element);
    return element.scrollWidth > element.clientWidth || all.getBoundingClientRect().width > element.getBoundingClientRect().width;
  }
  const tooHigh = () => space.scrollHeight > space.clientHeight;
  const moreLines = (size) => element.scrollHeight > element.clientHeight + size / 2;

  function run() {
    const inner = Object.assign(document.createElement('span'), { textContent: now.text });
    inner.dataset.text = now.text; // the copy that follows it
    element.classList.add('run');
    element.replaceChildren(inner);
    const way = inner.getBoundingClientRect().width / 2; // both are equally wide, each with its gap
    element.style.setProperty('--way', `${-way}px`);
    element.style.setProperty('--time', `${way / SPEED / 0.8}s`); // it stands still for a fifth of it
  }

  function fit() {
    element.classList.remove('two', 'run');
    element.style.removeProperty('--shrink');
    element.textContent = now.text;
    if (!now.names || !element.isConnected || !tooWide()) return;
    const usual = parseFloat(getComputedStyle(element).fontSize);
    const smallest = Math.min(SMALLEST, usual);
    const set = (size) => element.style.setProperty('--shrink', size / usual);
    // Tries smaller and smaller ones. Returns whether one is right.
    function shrink(from, to, wrong) {
      for (let size = from; size > to - 0.5; size -= 0.5) {
        set(Math.max(size, to));
        if (!wrong(size)) return true;
      }
      return false;
    }
    const between = now.names === 'keep' ? usual : Math.max(usual * ONE_LINE, smallest);
    if (now.names !== 'keep' && shrink(usual, between, tooWide)) return;
    if (now.rest === 'wrap' && wraps) {
      element.classList.add('two');
      if (now.names !== 'keep' && shrink(between, smallest, (size) => tooWide() || moreLines(size) || tooHigh())) return;
      if (shrink(between, smallest, () => tooWide() || tooHigh())) return; // the second line can end in "…"
      element.classList.remove('two');
    }
    if (now.names !== 'keep' && shrink(between, smallest, tooWide)) return;
    set(between); // it doesn't fit anyway, so in a size that reads well
    if (now.rest === 'run' && !calm.matches) run();
  }
  new ResizeObserver(fit).observe(space);

  return {
    fit,
    // Without `names`, it is a usual text that wraps by itself.
    show(text, { names, rest = 'wrap' } = {}) {
      if (text === now.text && names === now.names && rest === now.rest) return; // so that a running one goes on
      now = { text, names, rest };
      element.classList.toggle('free', !names);
      fit();
    },
  };
}
