import type { Scene, Vector3 } from 'three';
import { createRng } from '../core/rng';
import { CARS } from '../data/cars';
import { buildCar, type CarModel } from '../render/car/buildCar';
import { selectNear, type LodPolicy } from '../render/car/carLod';
import type { AiCarModel } from '../render/car/modelCar';
import { modelFitFor, upgradeCarView } from '../render/car/carModels';
import { CarView, type Pose } from '../render/car/carView';
import { AiDriver } from '../sim/ai/driver';
import type { RacingLine } from '../sim/ai/racingLine';
import { createContact, resolveWalls } from '../sim/collision/collision';
import type { Track } from '../sim/track/track';
import { calibrate } from '../sim/vehicle/calibrate';
import { FULL_ASSISTS, emptyInput, type CarSpec, type DriverInput } from '../sim/vehicle/types';
import { Vehicle } from '../sim/vehicle/vehicle';

export interface Rival {
  id: string;
  spec: CarSpec;
  vehicle: Vehicle;
  view: CarView;
  /** 도색(반사 프로브의 차 대역 색). */
  paint: number;
  prev: Pose;
  ai: AiDriver;
  input: DriverInput;
}

/** AI 차 도색(같은 차종이 여러 대여도 구별되게). */
const PAINTS = [0xc8102e, 0x1f3a93, 0xf2f2ee, 0x111214, 0xffb000, 0x2e8b57, 0x8a8f98, 0xff5a1f];

/** 플레이어와 같은 등급의 다른 차들(모자라면 반복). */
export function rivalSpecs(player: CarSpec, count: number, seed: number): CarSpec[] {
  const rng = createRng(seed);
  const pool = CARS.filter((c) => c.carClass === player.carClass && c.id !== player.id);
  const list = pool.length ? pool : CARS.filter((c) => c.id !== player.id);
  const out: CarSpec[] = [];
  const bag = [...list];
  for (let i = 0; i < count; i++) {
    if (bag.length === 0) bag.push(...list);
    out.push(bag.splice(Math.floor(rng.next() * bag.length), 1)[0]!);
  }
  return out;
}

/** AI 상대차들: 물리·운전자·화면 모델을 한데 묶어 관리한다. */
export class Rivals {
  readonly list: Rival[] = [];
  private readonly contact = createContact();
  private readonly scene: Scene;
  private readonly track: Track;
  private readonly line: RacingLine;
  private readonly lod: LodPolicy;
  private readonly prewarm?: (model: CarModel) => void;
  private readonly dist: number[] = [];
  private readonly near: boolean[] = [];

  /**
   * lod: 카메라 가까운 몇 대만 원본 텍스처 모델로 그리는 기준(나머지는 가벼운 버전).
   * prewarm: 실사 모델이 도착하면 부른다(가까운 버전 셰이더를 미리 컴파일해 바꿔 끼울 때 멈칫하지 않게).
   */
  constructor(scene: Scene, track: Track, line: RacingLine, lod: LodPolicy = { enter: 0, exit: 0, max: 0, margin: 0 }, prewarm?: (model: CarModel) => void) {
    this.scene = scene;
    this.track = track;
    this.line = line;
    this.lod = lod;
    this.prewarm = prewarm;
  }

  spawn(specs: readonly CarSpec[], slots: readonly { s: number; lateral: number }[], seed: number, gripScale: number, devModel = false): void {
    this.dispose();
    const rng = createRng(seed + 17);
    specs.forEach((spec, i) => {
      const slot = slots[i]!;
      const vehicle = new Vehicle(calibrate(spec));
      vehicle.placeAt(this.track, slot.s, slot.lateral);
      const paint = PAINTS[i % PAINTS.length]!;
      const model = buildCar(spec, paint);
      this.scene.add(model.root);
      // 실력은 조금씩 다르게(0.9 ~ 0.99): 매번 같은 순서로 끝나지 않게.
      const pace = 0.9 + rng.next() * 0.09;
      const ai = new AiDriver(this.track, this.line, vehicle, { pace, seed: i, gripScale });
      const prev = { x: vehicle.x, y: vehicle.y, z: vehicle.z, yaw: vehicle.yaw };
      const view = new CarView(model);
      this.list.push({ id: `ai${i}`, spec, vehicle, view, paint, prev, ai, input: emptyInput() });
      // AI 차는 차종별 원본을 같이 쓰고, 멀면 가벼운 버전(재질을 정점에 구워 합침)·가까우면 원본 텍스처로 그린다.
      void upgradeCarView(view, this.scene, spec, modelFitFor(spec, devModel), paint, true).then((ok) => {
        if (ok) this.prewarm?.(view.model);
      });
    });
  }

  savePrev(): void {
    for (const r of this.list) {
      r.prev.x = r.vehicle.x;
      r.prev.y = r.vehicle.y;
      r.prev.z = r.vehicle.z;
      r.prev.yaw = r.vehicle.yaw;
    }
  }

  /** 물리 한 스텝: AI 입력 → 차 → 벽. dragScale은 차마다(슬립스트림). */
  step(dt: number, all: readonly Vehicle[], gripScale: number, dragScale: (v: Vehicle) => number): void {
    for (const r of this.list) {
      r.ai.update(dt, all, r.input);
      r.vehicle.step(dt, r.input, { track: this.track, gripScale, assists: FULL_ASSISTS, dragScale: dragScale(r.vehicle) });
      resolveWalls(r.vehicle, this.track, this.contact);
    }
  }

  /** camera를 주면 거리 단계(가까운 몇 대만 원본 텍스처)도 고른다. */
  updateViews(alpha: number, headlights: number, camera?: Vector3): void {
    for (const r of this.list) {
      r.view.headlights = headlights;
      r.view.update(r.vehicle, r.prev, alpha);
    }
    if (camera) this.updateLod(camera);
  }

  private updateLod(camera: Vector3): void {
    const n = this.list.length;
    this.dist.length = n;
    for (let i = 0; i < n; i++) {
      const m = this.list[i]!.view.model as Partial<AiCarModel>;
      // 아직 실사 모델이 안 온 차(직접 만든 차)는 후보에서 뺀다.
      this.dist[i] = m.setNear ? this.list[i]!.view.model.root.position.distanceTo(camera) : Infinity;
      this.near[i] = m.near === true;
    }
    selectNear(this.dist, this.near, this.lod, this.near);
    for (let i = 0; i < n; i++) (this.list[i]!.view.model as Partial<AiCarModel>).setNear?.(this.near[i]!);
  }

  dispose(): void {
    for (const r of this.list) {
      this.scene.remove(r.view.model.root);
      r.view.model.dispose();
    }
    this.list.length = 0;
  }
}
