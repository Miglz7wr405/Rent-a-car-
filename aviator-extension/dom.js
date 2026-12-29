const SVG = new Set(["svg", "path", "line", "circle", "text"]);

export function el(tag, { text, ...props } = {}, ...children) {
  const svg = SVG.has(tag);
  const node = svg ? document.createElementNS("http://www.w3.org/2000/svg", tag) : document.createElement(tag);
  if (svg) for (const [name, value] of Object.entries(props)) node.setAttribute(name, value);
  else Object.assign(node, props);
  if (text !== undefined) node.textContent = text;
  node.append(...children);
  return node;
}
