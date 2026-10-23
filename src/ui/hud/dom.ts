const SVG_NS = 'http://www.w3.org/2000/svg';

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  parent?: Element,
  text?: string,
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  el.className = className;
  if (text !== undefined) el.textContent = text;
  parent?.appendChild(el);
  return el;
}

export function svg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>,
  parent?: Element,
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const k in attrs) el.setAttribute(k, String(attrs[k]));
  parent?.appendChild(el);
  return el;
}

/** 소수 한 자리로 줄인 숫자 문자열(-0은 0). 매 프레임 쓰는 속성값이 덜 바뀌게 한다. */
export function n1(v: number): string {
  return String(Math.round(v * 10) / 10 || 0);
}

// 아래 슬롯들은 값이 실제로 바뀔 때만 DOM에 쓴다(매 프레임 호출 전제).

export class TextSlot {
  private readonly node: Text;
  private last = '';

  constructor(el: Element) {
    this.node = el.appendChild(document.createTextNode(''));
  }

  set(v: string): void {
    if (v === this.last) return;
    this.last = v;
    this.node.data = v;
  }
}

export class AttrSlot {
  private readonly el: Element;
  private readonly name: string;
  private last: string | null;

  constructor(el: Element, name: string) {
    this.el = el;
    this.name = name;
    this.last = el.getAttribute(name);
  }

  set(v: string): void {
    if (v === this.last) return;
    this.last = v;
    this.el.setAttribute(this.name, v);
  }
}

export class ClassSlot {
  private readonly el: Element;
  private readonly name: string;
  private on: boolean;

  constructor(el: Element, name: string) {
    this.el = el;
    this.name = name;
    this.on = el.classList.contains(name);
  }

  set(on: boolean): void {
    if (on === this.on) return;
    this.on = on;
    this.el.classList.toggle(this.name, on);
  }
}

export class HiddenSlot {
  private readonly el: HTMLElement | SVGElement;
  private hidden: boolean;

  constructor(el: HTMLElement | SVGElement) {
    this.el = el;
    this.hidden = el.hasAttribute('hidden');
  }

  set(hidden: boolean): void {
    if (hidden === this.hidden) return;
    this.hidden = hidden;
    this.el.toggleAttribute('hidden', hidden);
  }
}
