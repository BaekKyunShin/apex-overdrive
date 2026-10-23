/** [위치 t, 값] 제어점. */
export type ProfilePoints = readonly (readonly [number, number])[];

/**
 * 단조 3차(Fritsch–Carlson) 보간 곡선. 제어점 사이에서 값이 넘치지 않아 차체 옆선이 출렁이지 않는다.
 * t 범위 밖은 끝값으로 고정한다.
 */
export class Profile {
  private readonly xs: number[];
  private readonly ys: number[];
  private readonly ms: number[];

  constructor(points: ProfilePoints) {
    const sorted = [...points].sort((a, b) => a[0] - b[0]);
    this.xs = sorted.map((p) => p[0]);
    this.ys = sorted.map((p) => p[1]);
    const n = this.xs.length;
    const d: number[] = [];
    for (let i = 0; i < n - 1; i++) d.push((this.ys[i + 1]! - this.ys[i]!) / (this.xs[i + 1]! - this.xs[i]!));
    const m: number[] = new Array<number>(n).fill(0);
    if (n > 1) {
      m[0] = d[0]!;
      m[n - 1] = d[n - 2]!;
      for (let i = 1; i < n - 1; i++) m[i] = d[i - 1]! * d[i]! <= 0 ? 0 : (d[i - 1]! + d[i]!) / 2;
      for (let i = 0; i < n - 1; i++) {
        if (d[i] === 0) {
          m[i] = 0;
          m[i + 1] = 0;
          continue;
        }
        const a = m[i]! / d[i]!;
        const b = m[i + 1]! / d[i]!;
        const s = a * a + b * b;
        if (s > 9) {
          const k = 3 / Math.sqrt(s);
          m[i] = k * a * d[i]!;
          m[i + 1] = k * b * d[i]!;
        }
      }
    }
    this.ms = m;
  }

  at(t: number): number {
    const xs = this.xs;
    const n = xs.length;
    if (n === 1 || t <= xs[0]!) return this.ys[0]!;
    if (t >= xs[n - 1]!) return this.ys[n - 1]!;
    let i = 0;
    while (i < n - 2 && t > xs[i + 1]!) i++;
    const h = xs[i + 1]! - xs[i]!;
    const s = (t - xs[i]!) / h;
    const s2 = s * s;
    const s3 = s2 * s;
    return (
      (2 * s3 - 3 * s2 + 1) * this.ys[i]! +
      (s3 - 2 * s2 + s) * h * this.ms[i]! +
      (-2 * s3 + 3 * s2) * this.ys[i + 1]! +
      (s3 - s2) * h * this.ms[i + 1]!
    );
  }
}
