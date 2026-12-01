import './settings.css';
import { h } from '../../kit/dom';
import { segmented, type Choice } from '../../kit/parts';
import { ASSIST_CHOICES, QUALITY_CHOICES, VOLUME_CHOICES } from '../model';
import type { ScreenRender } from '../types';
import { backPrompt, frame } from './common';
import { QUALITY_NOTE, assistDetail, qualityDetail, volumeDetail } from './settingsModel';

interface Def<T> {
  key: string;
  /** 항목 이름(줄의 이름표·설명 머리·접근성 이름이 모두 이 낱말이다). */
  label: string;
  choices: readonly Choice<T>[];
  value: T;
  store(value: T): void;
  /** 설명 칸을 만들고, 값이 바뀔 때마다 부를 함수를 돌려준다. */
  view(parent: HTMLElement): (value: T) => void;
}

/** 문장 안에서 떨어지면 어색한 낱말 묶음: 그 사이에서 줄이 바뀌지 않게 붙여 둔다. */
const TERMS: readonly string[] = ['계단 제거', '구동력 제어', '자세 제어', '드리프트 각', '브레이크 탭', '가속 페달', '주변 그림자'];
const bind = (text: string): string => TERMS.reduce((t, term) => t.replaceAll(term, term.replace(' ', '\u00A0')), text);

interface Line {
  /** 줄을 켜진(밝은)·꺼진(흐린) 모양으로 바꾸고 값 글자를 넣는다. */
  set(value: string, on: boolean): void;
  /** 가운데 칸(설명 글자 또는 막대). */
  mid: HTMLElement;
}

/**
 * 설명 칸의 표: 줄마다 (켜짐 표시) · 이름 · 가운데 칸 · 값. 세 항목이 같은 틀을 써서 높이와 자리가 같다.
 * mark = 줄 앞에 켜짐 표시(찬 점·빈 고리)를 둔다, numeric = 값을 숫자 글꼴로 찍는다.
 */
function detailTable(parent: Element, names: readonly string[], opts: { mark: boolean; numeric: boolean }): Line[] {
  const table = h('ul', `mn-set__table${opts.mark ? '' : ' is-plain'}`, parent);
  return names.map((name) => {
    const li = h('li', 'mn-set__line', table);
    if (opts.mark) h('span', 'mn-set__mark', li).setAttribute('aria-hidden', 'true');
    h('span', 'mn-set__lname', li, name);
    const mid = h('span', 'mn-set__lmid', li);
    const value = h('span', `mn-set__lvalue${opts.numeric ? ' k-num' : ''}`, li);
    return {
      mid,
      set(text, on) {
        li.classList.toggle('is-on', on);
        value.textContent = text;
      },
    };
  });
}

interface Row {
  el: HTMLElement;
  view: HTMLElement;
  label: string;
  options: readonly HTMLButtonElement[];
  /** index번째 선택지를 설명 칸에 풀어 쓴다. 돌려주는 값은 그 선택지의 이름. */
  describe(index: number): string;
}

/**
 * 설정: 왼쪽 단 — 가림막 위 맨 글자 + 헤어라인(차고·레이스 설정과 같은 그릇). 위는 항목 줄(이름 · 값), 아래는 포커스한 값의
 * 설명이 늘 같은 자리에 나온다(이름표 한 줄 → 설명 문장 → 표). 덩어리는 조작 안내 줄 바로 위에 붙는다.
 * 값은 ←→로 바로 바뀌고 저장된다. 화면을 다시 그리지 않고 설명 칸의 글자만 바꾼다.
 */
export const settings: ScreenRender = (ctx, root) => {
  const save = ctx.save;
  const s = save.data.settings;
  const body = frame(root, '설정');
  body.classList.add('mn-settings');

  const sheet = h('div', 'mn-set__sheet k-enter', body);
  sheet.dataset.plateHost = '';
  const list = h('div', 'mn-set__list', sheet);
  const detail = h('div', 'mn-set__detail k-enter', sheet);
  // 머리는 이름표 한 줄("그래픽 품질 · 높음"): 포커스한 값은 바로 위 흰 판에 이미 크게 있으므로 되풀이하지 않고, 설명 문장부터 읽힌다.
  const head = h('div', 'mn-set__dhead', detail);
  const headLabel = h('span', 'k-label', head);
  h('span', 'mn-set__dsep', head, ' · ').setAttribute('aria-hidden', 'true');
  const headValue = h('strong', 'mn-set__dvalue', head);
  const views = h('div', 'mn-set__views', detail);

  const rows: Row[] = [];
  const add = <T>(def: Def<T>): void => {
    const el = h('div', 'mn-set__row k-enter', list);
    // 이름은 조작부(radiogroup)의 aria-label이 준다. 보이는 이름표는 읽어 주지 않는다.
    h('span', 'mn-set__name', el, def.label).setAttribute('aria-hidden', 'true');
    const view = h('div', 'mn-set__view', views);
    view.id = `mn-set-${def.key}`;
    const update = def.view(view);
    // 보이지 않는 칸도 지금 값으로 채워 둔다: 설명 칸 높이가 처음부터 가장 긴 설명에 맞는다.
    update(def.value);
    const pick = segmented(el, { label: def.label, choices: def.choices, value: def.value, onChange: def.store });
    pick.el.setAttribute('aria-describedby', view.id);
    rows.push({
      el,
      view,
      label: def.label,
      options: pick.options,
      describe(index) {
        const choice = def.choices[index] ?? def.choices[0]!;
        update(choice.value);
        return choice.label;
      },
    });
  };

  add({
    key: 'quality',
    label: '그래픽 품질',
    choices: QUALITY_CHOICES,
    value: s.quality,
    // 직접 고른 품질이 곧 답이다: 출발 전 저사양 품질 안내는 다시 묻지 않는다.
    store: (v) =>
      save.update((d) => {
        d.settings.quality = v;
        d.settings.qualityCheck = 'answered';
      }),
    view(parent) {
      const summary = h('p', 'mn-set__summary', parent);
      // 언제 적용되는지는 설명 문장 바로 아래 줄에 둔다(값 이름 옆에 띄우지 않는다).
      h('p', 'mn-set__dnote', parent, QUALITY_NOTE);
      // 그 단계의 실제 수치 네 줄.
      const first = qualityDetail(s.quality, window.devicePixelRatio).lines;
      const lines = detailTable(parent, first.map((l) => l.name), { mark: false, numeric: true });
      first.forEach((l, i) => (lines[i]!.mid.textContent = bind(l.what)));
      return (v) => {
        const d = qualityDetail(v, window.devicePixelRatio);
        summary.textContent = bind(d.summary);
        d.lines.forEach((l, i) => lines[i]!.set(l.value, true));
      };
    },
  });

  add({
    key: 'assists',
    label: '주행 보조',
    choices: ASSIST_CHOICES,
    value: s.assists,
    store: (v) => save.update((d) => (d.settings.assists = v)),
    view(parent) {
      const summary = h('p', 'mn-set__summary', parent);
      // 네 장치와 이 단계에서 켜지는지.
      const systems = assistDetail(s.assists).systems;
      const lines = detailTable(parent, systems.map((sys) => sys.name), { mark: true, numeric: false });
      systems.forEach((sys, i) => (lines[i]!.mid.textContent = bind(sys.what)));
      return (v) => {
        const d = assistDetail(v);
        summary.textContent = bind(d.summary);
        d.systems.forEach((sys, i) => lines[i]!.set(sys.on ? '켬' : '끔', sys.on));
      };
    },
  });

  add({
    key: 'volume',
    label: '소리 크기',
    choices: VOLUME_CHOICES,
    value: s.volume,
    store: (v) => save.update((d) => (d.settings.volume = v)),
    view(parent) {
      const summary = h('p', 'mn-set__summary', parent);
      // 단계마다 한 줄: 얼마나 큰지 막대로 놓고, 지금 단계만 밝힌다.
      const steps = volumeDetail(s.volume).steps;
      const lines = detailTable(parent, steps.map((step) => step.name), { mark: true, numeric: true });
      steps.forEach((step, i) => {
        const bar = h('span', 'mn-set__bar', lines[i]!.mid);
        bar.style.setProperty('--v', String(step.level));
      });
      return (v) => {
        const d = volumeDetail(v);
        summary.textContent = d.summary;
        d.steps.forEach((step, i) => lines[i]!.set(step.value, step.on));
      };
    },
  });

  /** 설명 칸을 row의 index번째 선택지로 바꾼다. */
  const show = (row: Row, index: number): void => {
    headLabel.textContent = row.label;
    headValue.textContent = row.describe(index);
    for (const r of rows) {
      r.el.classList.toggle('is-active', r === row);
      r.view.classList.toggle('is-on', r === row);
    }
  };
  // 처음: 첫 줄의 지금 값(포커스가 놓일 자리).
  const first = rows[0]!;
  show(first, Math.max(0, first.options.findIndex((o) => o.classList.contains('is-selected'))));

  // 포커스가 옮겨 가면(방향키·마우스 올림) 그 선택지의 설명으로 바꾼다. 포커스 범위가 붙이는 `.is-focus`를 지켜본다.
  const follow = (): void => {
    const focused = list.querySelector<HTMLButtonElement>('.k-f.is-focus');
    const row = focused && rows.find((r) => r.el.contains(focused));
    if (focused && row) show(row, row.options.indexOf(focused));
  };
  const watch = typeof MutationObserver === 'undefined' ? null : new MutationObserver(follow);
  watch?.observe(list, { subtree: true, attributes: true, attributeFilter: ['class'] });

  return {
    prompts: [{ keys: ['↑', '↓'], label: '항목' }, { keys: ['←', '→'], label: '값 바꾸기' }, backPrompt(ctx)],
    dispose: () => watch?.disconnect(),
  };
};
