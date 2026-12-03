export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = "",
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}

export function button(label: string, className: string, onClick: () => void): HTMLButtonElement {
  const b = el("button", className, label);
  b.type = "button";
  b.addEventListener("click", onClick);
  return b;
}

/** Replaces whatever the overlay shows. */
export function setScreen(...nodes: Node[]): void {
  const root = document.getElementById("ui");
  if (!root) throw new Error("index.html needs a #ui element");
  root.replaceChildren(...nodes);
}
