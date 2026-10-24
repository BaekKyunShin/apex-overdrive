/**
 * 차 한 대의 레이스 진행: 관문(체크포인트)을 순서대로 지나야 랩을 인정하고, 3섹터 기록·역주행·달린 거리를 잰다.
 * 진행은 출발선 기준 거리 d(0~L)로 보고, 한 스텝 사이 변화는 ±L/2 안으로 펴서 이어 붙인다.
 */
export class RaceProgress {
  private readonly length: number;
  private readonly startS: number;
  private readonly gates: number[];
  private readonly sectorGate: number[];
  private nextGate = 1;
  private prevD = 0;
  private backTime = 0;
  private fwdTime = 0;
  private sectorStartMs = 0;
  private sectorsMs: number[] = [];
  /** 완주한 랩 수. */
  lapsDone = 0;
  lapTimeMs = 0;
  lastLapMs?: number;
  bestLapMs?: number;
  lastSectorsMs?: number[];
  bestSectorsMs: (number | undefined)[] = [undefined, undefined, undefined];
  /** 이번 update에서 끝난 섹터 번호(없으면 −1). */
  sectorDone = -1;
  /** 마지막으로 끝난 섹터의 시간(ms). */
  lastSectorMs = 0;
  lapDone = false;
  newBest = false;
  wrongWay = false;
  /** 출발선 기준 누적 거리(m). 순위 계산용. 그리드에서 출발선 뒤면 음수. */
  distance = 0;

  /** gateSpacing: 관문 간격(m). 섹터 경계는 관문에 맞춘다. */
  constructor(length: number, startS: number, gateSpacing = 60) {
    this.length = length;
    this.startS = startS;
    const n = Math.max(6, Math.round(length / gateSpacing / 3) * 3);
    this.gates = Array.from({ length: n }, (_, k) => (k * length) / n);
    this.sectorGate = [n / 3, (2 * n) / 3, n];
  }

  private progressOf(s: number): number {
    return (((s - this.startS) % this.length) + this.length) % this.length;
  }

  reset(s: number): void {
    const d = this.progressOf(s);
    this.prevD = d;
    this.distance = d > this.length / 2 ? d - this.length : d;
    this.nextGate = 1;
    this.lapsDone = 0;
    this.lapTimeMs = 0;
    this.lastLapMs = undefined;
    this.bestLapMs = undefined;
    this.lastSectorsMs = undefined;
    this.bestSectorsMs = [undefined, undefined, undefined];
    this.sectorsMs = [];
    this.sectorStartMs = 0;
    this.sectorDone = -1;
    this.lapDone = false;
    this.newBest = false;
    this.wrongWay = false;
    this.backTime = 0;
    this.fwdTime = 0;
  }

  update(s: number, dt: number): void {
    this.sectorDone = -1;
    this.lapDone = false;
    this.newBest = false;
    const L = this.length;
    const stepMs = dt * 1000;
    this.lapTimeMs += stepMs;
    const d = this.progressOf(s);
    let delta = d - this.prevD;
    if (delta > L / 2) delta -= L;
    else if (delta < -L / 2) delta += L;
    this.distance += delta;

    // 역주행: 초속 5m 넘게 뒤로 1.5초 → 경고, 앞으로 0.5초 → 해제
    const along = dt > 0 ? delta / dt : 0;
    if (along < -5) {
      this.backTime += dt;
      this.fwdTime = 0;
    } else if (along > 3) {
      this.fwdTime += dt;
      this.backTime = 0;
    }
    if (this.backTime > 1.5) this.wrongWay = true;
    if (this.wrongWay && this.fwdTime > 0.5) this.wrongWay = false;

    if (delta > 0) this.passGates(this.prevD, delta, stepMs);
    this.prevD = d;
  }

  /** prev에서 delta만큼 앞으로 간 사이에 지난 관문을 처리한다(통과 시각은 선형 보간). */
  private passGates(prev: number, delta: number, stepMs: number): void {
    const L = this.length;
    const n = this.gates.length;
    for (let guard = 0; guard < n + 1; guard++) {
      const gate = this.nextGate === n ? L : this.gates[this.nextGate]!;
      let ahead = gate - prev;
      if (ahead < 0) ahead += L;
      if (ahead > delta) return;
      const over = (delta - ahead) / delta;
      const atMs = this.lapTimeMs - over * stepMs;
      const sector = this.sectorGate.indexOf(this.nextGate);
      if (sector >= 0) this.finishSector(sector, atMs);
      if (this.nextGate === n) {
        this.finishLap(atMs);
        this.nextGate = 1;
      } else {
        this.nextGate++;
      }
    }
  }

  private finishSector(sector: number, atMs: number): void {
    const t = atMs - this.sectorStartMs;
    this.sectorsMs[sector] = t;
    this.lastSectorMs = t;
    this.sectorStartMs = atMs;
    const best = this.bestSectorsMs[sector];
    if (best === undefined || t < best) this.bestSectorsMs[sector] = t;
    this.sectorDone = sector;
  }

  private finishLap(atMs: number): void {
    this.lastLapMs = atMs;
    this.lastSectorsMs = this.sectorsMs.slice(0, 3);
    if (this.bestLapMs === undefined || atMs < this.bestLapMs - 0.5) {
      this.bestLapMs = atMs;
      this.newBest = true;
    }
    this.lapsDone++;
    this.lapDone = true;
    // 다음 랩 시간은 통과 뒤 남은 시간부터
    this.lapTimeMs -= atMs;
    this.sectorStartMs = 0;
    this.sectorsMs = [];
  }
}
