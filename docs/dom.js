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
  const prev = button.textContent;
  navigator.clipboard.writeText(text).then(
    () => {
      button.textContent = 'Copied';
      setTimeout(() => { button.textContent = prev; }, 1400);
    },
    () => {
      button.textContent = 'Select manually';
      setTimeout(() => { button.textContent = prev; }, 1600);
    }
  );
}
