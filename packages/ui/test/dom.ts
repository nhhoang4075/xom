import { Window } from "happy-dom";

const NAMES = [
  "window",
  "document",
  "navigator",
  "Node",
  "NodeFilter",
  "Element",
  "HTMLElement",
  "HTMLInputElement",
  "DocumentFragment",
  "Event",
  "CustomEvent",
  "FocusEvent",
  "KeyboardEvent",
  "MouseEvent",
  "MutationObserver",
  "ResizeObserver",
  "getComputedStyle",
  "requestAnimationFrame",
  "cancelAnimationFrame",
] as const;

export function installDom(): () => void {
  const browser = new Window({ url: "http://localhost:3000" });
  const originals = new Map<string, PropertyDescriptor | undefined>();
  const define = (name: string, value: unknown) => {
    originals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  };
  for (const name of NAMES) {
    const value = name === "window" ? browser : Reflect.get(browser, name);
    const isMethod = typeof value === "function" && /^[a-z]/.test(name);
    define(name, isMethod ? (value as (...args: unknown[]) => unknown).bind(browser) : value);
  }
  define("IS_REACT_ACT_ENVIRONMENT", true);

  return () => {
    browser.happyDOM.abort();
    for (const [name, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  };
}
