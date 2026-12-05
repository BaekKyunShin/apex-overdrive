import type { DriverInput } from '../sim/vehicle/types';

export type Action =
  | 'throttle'
  | 'brake'
  | 'left'
  | 'right'
  | 'handbrake'
  | 'nitro'
  | 'camera'
  | 'reset'
  | 'pause'
  | 'retry'
  | 'confirm'
  | 'devCarPrev'
  | 'devCarNext'
  | 'devAssist';

/**
 * KeyboardEvent.code 기준(자판 배열·한글 입력 상태와 무관).
 * 한 가지 일에 키 하나(헷갈리지 않게): 운전은 방향키, 부스트(nitro)는 Shift, 일시정지는 Esc. 변속은 언제나 자동이다.
 */
export const DEFAULT_BINDINGS: Readonly<Record<Action, readonly string[]>> = {
  throttle: ['ArrowUp'],
  brake: ['ArrowDown'],
  left: ['ArrowLeft'],
  right: ['ArrowRight'],
  handbrake: ['Space'],
  nitro: ['ShiftLeft', 'ShiftRight'],
  camera: ['KeyC'],
  reset: ['KeyR'],
  pause: ['Escape'],
  /** 기록 도전 다시 시작(맥 자판에는 'delete'라고 적힌 키). */
  retry: ['Backspace'],
  /** 기록 도전 안내 카드 닫기. */
  confirm: ['Enter', 'NumpadEnter'],
  devCarPrev: ['BracketLeft'],
  devCarNext: ['BracketRight'],
  devAssist: ['KeyT'],
};

interface KeyEventLike extends Event {
  code: string;
  repeat: boolean;
}

export class KeyboardInput {
  private readonly down = new Set<string>();
  private readonly pressed = new Set<string>();
  private readonly bindings: Readonly<Record<Action, readonly string[]>>;
  private readonly gameCodes: Set<string>;
  private readonly target: EventTarget;

  constructor(target: EventTarget, bindings = DEFAULT_BINDINGS) {
    this.target = target;
    this.bindings = bindings;
    this.gameCodes = new Set(Object.values(bindings).flat());
    target.addEventListener('keydown', this.onDown);
    target.addEventListener('keyup', this.onUp);
    target.addEventListener('blur', this.onBlur);
  }

  private readonly onDown = (e: Event): void => {
    const k = e as KeyEventLike;
    if (this.gameCodes.has(k.code)) e.preventDefault?.();
    if (!k.repeat && !this.down.has(k.code)) this.pressed.add(k.code);
    this.down.add(k.code);
  };

  private readonly onUp = (e: Event): void => {
    this.down.delete((e as KeyEventLike).code);
  };

  private readonly onBlur = (): void => {
    this.down.clear();
    this.pressed.clear();
  };

  isDown(action: Action): boolean {
    return this.bindings[action].some((c) => this.down.has(c));
  }

  wasPressed(action: Action): boolean {
    return this.bindings[action].some((c) => this.pressed.has(c));
  }

  /** 한 프레임이 끝나면 호출: 이번 프레임의 '눌림' 기록을 지운다. */
  endFrame(): void {
    this.pressed.clear();
  }

  readDriver(out: DriverInput): DriverInput {
    out.throttle = this.isDown('throttle') ? 1 : 0;
    out.brake = this.isDown('brake') ? 1 : 0;
    out.steer = (this.isDown('right') ? 1 : 0) - (this.isDown('left') ? 1 : 0);
    out.handbrake = this.isDown('handbrake');
    out.nitro = this.isDown('nitro');
    out.shiftUp = false;
    out.shiftDown = false;
    out.steerMode = 'keyboard';
    return out;
  }

  dispose(): void {
    this.target.removeEventListener('keydown', this.onDown);
    this.target.removeEventListener('keyup', this.onUp);
    this.target.removeEventListener('blur', this.onBlur);
  }
}
