/**
 * 화면 주기 재기: 게임 루프를 돌리기 전에 빈 rAF 콜백을 몇 번 받아 가장 짧은 간격을 낸다 = 이 화면·브라우저가 허락하는 가장 짧은 프레임 주기
 * (60Hz 16.7 · 120Hz 8.3 · 50Hz 20 · 절전 모드의 30fps 상한 33.3ms). 저사양 판정은 이 주기에 견준다(src/app/perfProbe.ts):
 * 상한 때문에 느린 것은 PC가 느린 것이 아니다. 가장 짧은 값을 쓰므로 멈칫한 프레임이 섞여도 된다.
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

/** frames번 이어지는 빈 rAF의 가장 짧은 간격(ms). 간격이 없으면 Infinity. */
export function measureFramePeriod(frames = 12, raf: (cb: FrameRequestCallback) => number = (cb) => requestAnimationFrame(cb)): Promise<number> {
  return new Promise((done) => {
    const times: number[] = [];
    const step = (t: number): void => {
      times.push(t);
      if (times.length >= frames) done(minInterval(times));
      else raf(step);
    };
    if (frames > 0) raf(step);
    else done(Infinity);
  });
}
