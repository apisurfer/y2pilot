// Attributes (true sets an empty one, false and undefined leave it out) and a click handler.
interface Props {
  onClick?: () => void;
  [attribute: string]: string | boolean | undefined | (() => void);
}

// Builds an element. Text goes in as text nodes, never as HTML, so playlist names
// can't inject markup into YouTube's page.
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Props = {},
  ...children: Array<Node | string | null>
): HTMLElementTagNameMap[K] {
  const { onClick, ...attributes } = props;
  const element = document.createElement(tag);
  if (onClick) {
    element.addEventListener("click", onClick);
  }
  for (const [name, value] of Object.entries(attributes)) {
    if (value === true) {
      element.setAttribute(name, "");
    } else if (typeof value === "string") {
      element.setAttribute(name, value);
    }
  }
  element.append(...children.filter((child) => child !== null));
  return element;
}
