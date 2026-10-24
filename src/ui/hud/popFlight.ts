import { n1 } from './dom';

/** 소수 둘째 자리까지(속성값이 프레임마다 덜 바뀌게). */
export function n2(v: number): string {
  return String(Math.round(v * 100) / 100 || 0);
}

/** 요소 중심에서 목표 사각형 중심까지(px). 목표가 없거나 크기가 0이면 제자리(0, 0). */
export function flightDelta(from: Element, to: DOMRect | null): { dx: number; dy: number } {
  if (!to || to.width + to.height <= 0) return { dx: 0, dy: 0 };
  const r = from.getBoundingClientRect();
  return { dx: to.left + to.width / 2 - (r.left + r.width / 2), dy: to.top + to.height / 2 - (r.top + r.height / 2) };
}

/**
 * 확정된 +점수 연출 키프레임: 제자리에서 튀어나와 flyFrom(0~1)까지 머문 뒤 (dx, dy)로 날아가 사라진다.
 * 오른쪽으로 먼저 빠졌다가 목표로 꺾여 드는 2차 곡선이고 점점 빨라진다. dx = dy = 0이면 제자리에서 위로 사라진다.
 */
export function popFlightFrames(dx: number, dy: number, flyFrom: number, samples = 8): Keyframe[] {
  const frames: Keyframe[] = [
    { offset: 0, transform: 'translate(0px, 10px) scale(0.45)', opacity: 0, easing: 'cubic-bezier(.2,.9,.25,1)' },
    { offset: 0.1, transform: 'translate(0px, 0px) scale(1.18)', opacity: 1 },
    { offset: 0.2, transform: 'translate(0px, 0px) scale(1)', opacity: 1 },
    { offset: flyFrom, transform: 'translate(0px, -6px) scale(1)', opacity: 1 },
  ];
  if (dx === 0 && dy === 0) {
    frames.push({ offset: 1, transform: 'translate(0px, -16px) scale(1)', opacity: 0 });
    return frames;
  }
  const cx = dx * 0.92;
  const cy = -Math.abs(dy) * 0.12;
  for (let k = 1; k <= samples; k++) {
    const s = k / samples;
    const u = s * s;
    const x = 2 * (1 - u) * u * cx + u * u * dx;
    const y = -6 * (1 - u) * (1 - u) + 2 * (1 - u) * u * cy + u * u * dy;
    frames.push({
      offset: flyFrom + (1 - flyFrom) * s,
      transform: `translate(${n1(x)}px, ${n1(y)}px) scale(${n2(1 - 0.78 * u)})`,
      opacity: k === samples ? 0 : 1,
    });
  }
  return frames;
}
