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
