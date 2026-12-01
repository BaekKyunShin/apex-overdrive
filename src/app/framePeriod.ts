/**
 * 화면 주기: 빈 프레임(장면을 그리지 않는 rAF) 몇 개의 가장 짧은 간격 = 이 화면·브라우저가 허락하는 가장 짧은 프레임 주기
 * (60Hz 16.7 · 120Hz 8.3 · 50Hz 20 · 절전 모드의 30fps 상한 33.3ms). Game이 첫 화면 가림막이 다 덮인 동안 잰다.
 * 저사양 판정은 이 주기에 견준다(src/app/perfProbe.ts): 상한 때문에 느린 것은 PC가 느린 것이 아니다.
 * 가장 짧은 값을 쓰므로 에셋을 받느라 멈칫한 프레임이 섞여도 된다.
 */

/** rAF 시각들(ms)의 이웃 간격 중 가장 짧은 것. 간격이 없으면(0 이하는 무시) Infinity. */
export function minInterval(timestamps: readonly number[]): number {
  let min = Infinity;
  for (let i = 1; i < timestamps.length; i++) {
    const d = timestamps[i]! - timestamps[i - 1]!;
    if (d > 0 && d < min) min = d;
  }
  return min;
}
