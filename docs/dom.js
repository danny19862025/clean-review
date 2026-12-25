export const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
export const clamp01 = (v) => Math.min(1, Math.max(0, v));
export const ramp = (v, a, b) => clamp01((v - a) / (b - a));
export const smooth = (v) => v * v * (3 - 2 * v);

export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function clearNode(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

export function copyText(button, text) {
  if (!navigator.clipboard) return;
  // A second click must not mistake "Copied" for the button's own label.
  button.dataset.label ??= button.textContent;
  const { label } = button.dataset;
  navigator.clipboard.writeText(text).then(
    () => {
      button.textContent = tr('Copied');
      setTimeout(() => { button.textContent = label; }, 1400);
    },
    () => {
      button.textContent = tr('Select manually');
      setTimeout(() => { button.textContent = label; }, 1600);
    }
  );
}
