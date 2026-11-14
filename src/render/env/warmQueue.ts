/**
 * 무거운 준비 작업(텍스처를 GPU에 올리기 등)을 쉬는 프레임에 하나씩, 사이를 두고 내보내는 차례(순수 로직).
 * 한 번에 몰아 하면 그 프레임이 길게 멈추므로, 화면이 거의 멈춰 있는 동안 띄엄띄엄 나눠 한다.
 */
export class WarmQueue<K> {
  private readonly gap: number;
  private readonly items: K[] = [];
  private wait: number;

  /** gap = 넣은 뒤 첫 것을 내보내기까지, 그리고 하나 내보낸 뒤 다음 것까지 쉬는 시간(초). */
  constructor(gap: number) {
    this.gap = gap;
    this.wait = gap;
  }

  get size(): number {
    return this.items.length;
  }

  /** 준비가 끝난 것을 차례에 넣는다(이미 있으면 그대로). */
  add(key: K): void {
    if (this.items.includes(key)) return;
    if (this.items.length === 0) this.wait = this.gap;
    this.items.push(key);
  }

  clear(): void {
    this.items.length = 0;
    this.wait = this.gap;
  }

  /** dt초 진행. idle(쉬는 프레임)이고 간격이 지났으면 이번 프레임에 처리할 것을 하나 내보낸다. */
  next(dt: number, idle: boolean): K | undefined {
    if (this.items.length === 0) return undefined;
    this.wait -= dt;
    if (!idle || this.wait > 0) return undefined;
    this.wait = this.gap;
    return this.items.shift();
  }
}
