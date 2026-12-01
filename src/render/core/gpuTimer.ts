/**
 * GPU 시간 재기(EXT_disjoint_timer_query_webgl2): 한 프레임을 이름 붙인 구간 여러 개로 나눠 잰다.
 * TIME_ELAPSED 쿼리는 겹칠 수 없으므로 구간은 이어 붙인다(segment가 앞 구간을 닫고 새 구간을 연다).
 * 결과는 몇 프레임 뒤에 나오므로 poll로 끝난 프레임만 받는다. 그사이 GPU가 끊겼으면(disjoint) 기다리던 프레임은 버린다.
 * 확장이 없으면(사파리) create가 null.
 * WebGL 컨텍스트당 하나만 쓴다: TIME_ELAPSED 쿼리는 겹칠 수 없어 같은 컨텍스트에 타이머가 둘이면 서로 깨뜨린다.
 * ANGLE-Metal(맥)에서는 겹쳐 도는 프레임 때문에 경과 시간이 실제 비용보다 크게 나온다 — 비용 판정에 쓰지 않는다
 * (저사양 품질 안내는 메뉴 rAF 간격으로 판정한다, src/app/qualityAdvice.ts).
 */

interface TimerQueryExt {
  TIME_ELAPSED_EXT: number;
  GPU_DISJOINT_EXT: number;
}

/** 쓰는 GL 기능만(시험에서 가짜로 바꿔 끼운다). WebGL2RenderingContext가 그대로 맞는다. */
export interface TimerGl {
  readonly QUERY_RESULT: number;
  readonly QUERY_RESULT_AVAILABLE: number;
  getExtension(name: string): unknown;
  createQuery(): WebGLQuery | null;
  deleteQuery(q: WebGLQuery | null): void;
  beginQuery(target: number, q: WebGLQuery): void;
  endQuery(target: number): void;
  getQueryParameter(q: WebGLQuery, pname: number): unknown;
  getParameter(pname: number): unknown;
}

export interface FrameTiming {
  /** 구간 합(ms). */
  total: number;
  /** 구간 이름별(ms). 같은 이름은 더한다. */
  parts: Map<string, number>;
}

interface PendingFrame {
  parts: { label: string; query: WebGLQuery }[];
}

/** 결과를 기다리는 프레임 상한: 넘으면 새 프레임은 재지 않는다(쿼리가 끝없이 쌓이지 않게). */
export const MAX_IN_FLIGHT = 6;

export class GpuTimer {
  private readonly gl: TimerGl;
  private readonly ext: TimerQueryExt;
  private readonly pool: WebGLQuery[] = [];
  private readonly flight: PendingFrame[] = [];
  private current: PendingFrame | null = null;
  private open = false;
  private label: string | undefined;

  static create(gl: TimerGl): GpuTimer | null {
    const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerQueryExt | null;
    return ext ? new GpuTimer(gl, ext) : null;
  }

  private constructor(gl: TimerGl, ext: TimerQueryExt) {
    this.gl = gl;
    this.ext = ext;
  }

  /** 지금 열린 구간 이름(없으면 undefined): 끼어든 구간(그림자) 뒤에 원래 구간으로 돌아갈 때. */
  get segmentLabel(): string | undefined {
    return this.open ? this.label : undefined;
  }

  /** 프레임 재기 시작. 결과를 기다리는 프레임이 많으면 false(이번 프레임의 구간은 무시된다). */
  beginFrame(): boolean {
    if (this.current) this.endFrame();
    if (this.flight.length >= MAX_IN_FLIGHT) return false;
    this.current = { parts: [] };
    return true;
  }

  /** 앞 구간을 닫고 label 구간을 연다(beginFrame과 endFrame 사이에서만). */
  segment(label: string): void {
    const f = this.current;
    if (!f) return;
    this.close();
    const q = this.pool.pop() ?? this.gl.createQuery();
    if (!q) return;
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q);
    this.open = true;
    this.label = label;
    f.parts.push({ label, query: q });
  }

  endFrame(): void {
    const f = this.current;
    if (!f) return;
    this.close();
    this.current = null;
    if (f.parts.length > 0) this.flight.push(f);
  }

  /** 결과가 나온 프레임(오래된 것부터). */
  poll(): FrameTiming[] {
    const out: FrameTiming[] = [];
    if (this.flight.length === 0) return out;
    // 끊김(전원·클럭 변화 등)은 기다리던 쿼리 값을 믿을 수 없게 만든다.
    if (this.gl.getParameter(this.ext.GPU_DISJOINT_EXT)) {
      for (const f of this.flight.splice(0)) this.recycle(f);
      return out;
    }
    while (this.flight.length > 0) {
      const f = this.flight[0]!;
      // 구간 결과가 모두 나온 프레임만(드라이버가 낸 순서대로 끝낸다고 기대하지 않는다).
      if (!f.parts.every((p) => this.gl.getQueryParameter(p.query, this.gl.QUERY_RESULT_AVAILABLE))) break;
      this.flight.shift();
      const parts = new Map<string, number>();
      let total = 0;
      for (const p of f.parts) {
        const ms = Number(this.gl.getQueryParameter(p.query, this.gl.QUERY_RESULT)) / 1e6;
        parts.set(p.label, (parts.get(p.label) ?? 0) + ms);
        total += ms;
      }
      this.recycle(f);
      out.push({ total, parts });
    }
    return out;
  }

  dispose(): void {
    this.close();
    if (this.current) this.recycle(this.current);
    this.current = null;
    for (const f of this.flight.splice(0)) this.recycle(f);
    for (const q of this.pool.splice(0)) this.gl.deleteQuery(q);
  }

  private close(): void {
    if (!this.open) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.open = false;
  }

  private recycle(f: PendingFrame): void {
    for (const p of f.parts) this.pool.push(p.query);
  }
}
