import type { Scene, Vector3 } from 'three';
import { createRng } from '../core/rng';
import type { Driver } from '../data/drivers';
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
import type { RivalEntry, Team } from './lineup';

export interface Rival {
  id: string;
  spec: CarSpec;
  /** 이 차를 모는 가상 드라이버와 팀(순위표·결과표의 정체성). */
  driver: Driver;
  team: Team;
  vehicle: Vehicle;
  view: CarView;
  /** 도색 = 팀 색(반사 프로브의 차 대역 색으로도 쓴다). */
  paint: number;
  /** 순위표·결과표의 팀 색 띠(CSS 색, 도색과 같은 색). */
  color: string;
  prev: Pose;
  ai: AiDriver;
  input: DriverInput;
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

  /** entries = 상대 그리드(차종·드라이버·팀 색, lineup.ts rivalLineup). 그리드 칸 순서대로 세운다. */
  spawn(entries: readonly RivalEntry[], slots: readonly { s: number; lateral: number }[], seed: number, gripScale: number, devModel = false): void {
    this.dispose();
    const rng = createRng(seed + 17);
    entries.forEach((entry, i) => {
      const { spec, paint } = entry;
      const slot = slots[i]!;
      const vehicle = new Vehicle(calibrate(spec));
      vehicle.placeAt(this.track, slot.s, slot.lateral);
      const model = buildCar(spec, paint);
      this.scene.add(model.root);
      // 실력은 조금씩 다르게(0.9 ~ 0.99): 매번 같은 순서로 끝나지 않게.
      const pace = 0.9 + rng.next() * 0.09;
      const ai = new AiDriver(this.track, this.line, vehicle, { pace, seed: i, gripScale });
      const prev = { x: vehicle.x, y: vehicle.y, z: vehicle.z, yaw: vehicle.yaw };
      const view = new CarView(model);
      this.list.push({ id: `ai${i}`, spec, driver: entry.driver, team: entry.team, vehicle, view, paint, color: entry.color, prev, ai, input: emptyInput() });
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
