// One button, as the phone and the app on the PC both show it.
const { drawIcon } = await import(`/icons.js${new URL(import.meta.url).search}`);

const ANSWER_MS = 2500;

// The program's own icon, or our drawing when this PC doesn't have it.
export function iconOf({ picture, icon }) {
  if (!picture) return drawIcon(icon);
  const image = Object.assign(new Image(), { src: `/pictures/${picture}.png`, alt: '', draggable: false });
  image.onerror = () => image.replaceWith(drawIcon(icon));
  return image;
}

// Whether there is something to choose in it: Start for a closed program, or one of several things.
export const canGrow = ({ state, choices }) => state === 'closed' || choices?.list.length > 1;

export function makeTile() {
  const element = document.createElement('button');
  element.type = 'button';
  element.className = 'button';
  const icon = Object.assign(document.createElement('span'), { className: 'icon' });
  const label = Object.assign(document.createElement('span'), { className: 'label' });
  label.setAttribute('aria-live', 'polite');
  element.append(icon, label);
  const more = Object.assign(document.createElement('span'), { className: 'more' }); // the triangle

  let usual = '';
  let answering;
  return {
    element,
    look(now) {
      element.dataset.colour = now.colour;
      element.dataset.state = now.state || '';
      if (canGrow(now)) element.append(more);
      else more.remove();
      icon.replaceChildren(iconOf(now));
      usual = now.label;
      if (!answering) label.textContent = usual;
    },
    answer(message) {
      if (!message) return;
      label.textContent = message;
      clearTimeout(answering);
      answering = setTimeout(() => { answering = undefined; label.textContent = usual; }, ANSWER_MS);
    },
  };
}
