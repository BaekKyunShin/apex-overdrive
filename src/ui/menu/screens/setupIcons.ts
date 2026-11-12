import type { TimeOfDay, Weather } from '../../../data/conditions';
import { svg } from '../../kit/dom';

/**
 * 레이스 설정의 시간대·날씨 아이콘(24×24 선 그림, 색은 글자색을 따른다 — 흰 판 위에서는 검게 뒤집힌다).
 * 시간대 셋은 지평선을 함께 그려 "해의 높이"로 읽히고, 날씨 넷은 하늘에 떠 있는 것만 그린다.
 * 선 굵기·끝 모양은 setup.css의 `.mn-ico`.
 */
export type IconName = TimeOfDay | Weather;

interface Shape {
  /** 선으로 그리는 path들. */
  paths?: readonly string[];
  /** 원: [cx, cy, r]. */
  circles?: readonly (readonly [number, number, number])[];
  /** paths·circles를 가운데(12, 12) 둘레로 이 각도들(°)만큼 돌려 겹쳐 그린다. */
  spin?: readonly number[];
}

const SHAPES: Readonly<Record<IconName, Shape>> = {
  // 낮: 지평선 위로 높이 뜬 해.
  day: {
    circles: [[12, 9.5, 3.6]],
    paths: ['M12 2v1.6', 'M5.3 9.5H3.7', 'M20.3 9.5h-1.6', 'M7.26 4.76 6.13 3.63', 'M16.74 4.76l1.13-1.13', 'M4 19h16'],
  },
  // 노을: 지평선에 반쯤 걸린 해.
  sunset: {
    paths: ['M7 16a5 5 0 0 1 10 0', 'M12 8.4V6.6', 'M6.7 10.7 5.4 9.4', 'M17.3 10.7l1.3-1.3', 'M3 16h18', 'M8 19.6h8'],
  },
  // 밤: 초승달.
  night: {
    paths: ['M20.3 13.4A8.4 8.4 0 1 1 10.6 3.7a6.9 6.9 0 0 0 9.7 9.7z'],
  },
  // 맑음: 구름 없는 해.
  clear: {
    circles: [[12, 12, 3.9]],
    paths: ['M12 3v2', 'M12 19v2', 'M3 12h2', 'M19 12h2', 'M5.64 5.64l1.41 1.41', 'M16.95 16.95l1.41 1.41', 'M5.64 18.36l1.41-1.41', 'M16.95 7.05l1.41-1.41'],
  },
  // 비: 구름과 빗줄기.
  rain: {
    paths: ['M7.5 14.5H17a3.75 3.75 0 0 0 .6-7.45A5.5 5.5 0 0 0 7 6.9a3.85 3.85 0 0 0 .5 7.6z', 'M8.2 17.6l-1 3', 'M12.7 17.6l-1 3', 'M17.2 17.6l-1 3'],
  },
  // 안개: 층층이 깔린 뿌연 띠.
  fog: {
    paths: ['M5 6.5h14', 'M3 10.5h10', 'M16.5 10.5H21', 'M3 14.5h4.5', 'M11 14.5h10', 'M6 18.5h12'],
  },
  // 눈: 눈 결정(가지 하나를 60°씩 돌려 여섯).
  snow: {
    paths: ['M12 12V3.2', 'M9.6 5.4 12 7.6l2.4-2.2'],
    spin: [0, 60, 120, 180, 240, 300],
  },
};

/** 아이콘 SVG 요소. 장식이라 접근성 트리에서 빠진다(이름은 옆의 글자가 준다). */
export function icon(name: IconName, cls = ''): SVGSVGElement {
  const el = svg('svg', { class: `mn-ico ${cls}`.trim(), viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' });
  el.dataset.icon = name;
  const shape = SHAPES[name];
  for (const deg of shape.spin ?? [0]) {
    const g = deg === 0 ? el : svg('g', { transform: `rotate(${deg} 12 12)` }, el);
    for (const d of shape.paths ?? []) svg('path', { d }, g);
    for (const [cx, cy, r] of shape.circles ?? []) svg('circle', { cx, cy, r }, g);
  }
  return el;
}
