/** 순위가 바뀐 순간: 내가 그 차를 앞질렀거나(gained) 그 차에게 앞질렸다(lost). */
export interface OvertakeEvent {
  /** 상대 차 번호(others 배열 순서). */
  index: number;
  kind: 'gained' | 'lost';
  /** 바로 전까지 그 차의 슬립스트림을 타다가 앞질렀다(SLIPSTREAM PASS). */
  slipstream: boolean;
}

export interface OvertakeOptions {
  /** 앞뒤가 이만큼(m) 넘게 벌어져야 순서가 바뀐 것으로 본다(나란히 달릴 때 깜박임 방지). */
  hysteresis: number;
  /** 같은 차를 다시 앞질러 세기까지 기다리는 시간(초). 서로 주고받으며 점수를 버는 것을 막는다. */
  cooldown: number;
  /** 이 세기 이상이어야 슬립스트림을 탄 것으로 친다. */
  slipMin: number;
  /** 그 차 뒤에서 이만큼(초) 넘게 탔어야 한다. */
  slipNeed: number;
  /** 슬립스트림에서 빠진 뒤 이 시간(초) 안에 앞질러야 한다(옆으로 빠져 나란히 달리는 시간 포함). */
  slipMemory: number;
}

export const OVERTAKE: OvertakeOptions = { hysteresis: 1, cooldown: 5, slipMin: 0.15, slipNeed: 0.6, slipMemory: 4 };

/**
 * 추월 판정: 레이스 누적 거리(출발선 기준 m)로 상대 차마다 앞뒤를 기억하고, 순서가 바뀌면 알린다.
 * 한 바퀴 뒤처진 차를 따라잡는 것은 거리 차가 한 바퀴만큼 나므로 추월로 세지 않는다.
 */
export class OvertakeTracker {
  private readonly opts: OvertakeOptions;
  private ahead = new Uint8Array(0);
  private cool = new Float64Array(0);
  private draft = new Float64Array(0);
  private since = new Float64Array(0);

  constructor(opts: Partial<OvertakeOptions> = {}) {
    this.opts = { ...OVERTAKE, ...opts };
  }

  /** 레이스 시작(그리드): 지금 순서를 기억만 한다. */
  reset(me: number, others: readonly number[]): void {
    const n = others.length;
    this.ahead = new Uint8Array(n);
    this.cool = new Float64Array(n);
    this.draft = new Float64Array(n);
    this.since = new Float64Array(n).fill(Infinity);
    for (let i = 0; i < n; i++) this.ahead[i] = me > others[i]! ? 1 : 0;
  }

  /**
   * 매 프레임. me·others = 누적 거리(m), slipIndex = 지금 슬립스트림을 주는 차 번호(없으면 −1), slipFactor = 그 세기.
   * 사건은 out에 덧붙인다.
   */
  update(dt: number, me: number, others: readonly number[], slipIndex: number, slipFactor: number, out: OvertakeEvent[]): void {
    if (others.length !== this.ahead.length) {
      this.reset(me, others);
      return;
    }
    const o = this.opts;
    for (let i = 0; i < others.length; i++) {
      this.cool[i] = Math.max(0, this.cool[i]! - dt);
      if (i === slipIndex && slipFactor >= o.slipMin) {
        this.draft[i] = this.draft[i]! + dt;
        this.since[i] = 0;
      } else {
        this.since[i] = this.since[i]! + dt;
        if (this.since[i]! > o.slipMemory) this.draft[i] = 0;
      }
      const diff = me - others[i]!;
      if (!this.ahead[i] && diff > o.hysteresis) {
        this.ahead[i] = 1;
        if (this.cool[i]! > 0) continue;
        const slipstream = this.draft[i]! >= o.slipNeed && this.since[i]! <= o.slipMemory;
        this.cool[i] = o.cooldown;
        this.draft[i] = 0;
        out.push({ index: i, kind: 'gained', slipstream });
      } else if (this.ahead[i] && diff < -o.hysteresis) {
        this.ahead[i] = 0;
        out.push({ index: i, kind: 'lost', slipstream: false });
      }
    }
  }
}

/** 추월 점수: 그냥 추월 800, 슬립스트림 추월 1500. */
export function overtakePoints(slipstream: boolean): number {
  return slipstream ? 1500 : 800;
}

/** 추월 니트로 보너스(탱크 비율). */
export function overtakeNitro(slipstream: boolean): number {
  return slipstream ? 0.08 : 0.04;
}
