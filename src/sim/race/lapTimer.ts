/**
 * 출발선 통과로 랩을 잰다. 코스 반대편(진행률 35~65%)을 지나야 다음 통과를 랩으로 인정해,
 * 출발선 근처에서 앞뒤로 오가는 것은 랩으로 치지 않는다. (M2에서 체크포인트·섹터로 확장)
 */
export class LapTimer {
  private readonly length: number;
  private readonly startS: number;
  private prev = 0;
  private armed = false;
  lap = 1;
  lapTimeMs = 0;
  lastLapMs?: number;
  bestLapMs?: number;
  /** 이번 update에서 최고 기록이 나왔는지. */
  newBest = false;
  /** 이번 update에서 랩을 마쳤는지. */
  lapDone = false;

  constructor(length: number, startS: number) {
    this.length = length;
    this.startS = startS;
  }

  private progress(s: number): number {
    return (((s - this.startS) % this.length) + this.length) % this.length;
  }

  reset(s: number): void {
    this.prev = this.progress(s);
    this.armed = false;
    this.lap = 1;
    this.lapTimeMs = 0;
    this.lastLapMs = undefined;
    this.bestLapMs = undefined;
    this.newBest = false;
    this.lapDone = false;
  }

  update(s: number, dt: number): void {
    this.newBest = false;
    this.lapDone = false;
    this.lapTimeMs += dt * 1000;
    const d = this.progress(s);
    const L = this.length;
    if (d > L * 0.35 && d < L * 0.65) this.armed = true;
    if (this.armed && this.prev > L * 0.75 && d < L * 0.25) {
      // 통과 순간을 선형 보간해 프레임 단위 오차를 줄인다.
      const over = d / (d + (L - this.prev)) || 0;
      const lapMs = this.lapTimeMs - over * dt * 1000;
      this.lastLapMs = lapMs;
      if (this.bestLapMs === undefined || lapMs < this.bestLapMs - 0.5) {
        this.bestLapMs = lapMs;
        this.newBest = true;
      }
      this.lap++;
      this.lapTimeMs = over * dt * 1000;
      this.armed = false;
      this.lapDone = true;
    }
    this.prev = d;
  }
}
