import { Color, LinearSRGBColorSpace, PerspectiveCamera, Scene, Vector3, WebGLRenderer, type Mesh, type Object3D, type ShaderMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { CARS } from '../../data/cars';
import { createGhostPose } from '../../sim/race/ghostPlayback';
import type { CarSpec } from '../../sim/vehicle/types';
import { CAR_MODEL_FITS } from './carModels';
import { GHOST_OPACITY, GhostCar } from './ghostCar';
import { createAiCar, loadCarTemplate } from './modelCar';

const specOf = (id: string): CarSpec => CARS.find((c) => c.id === id)!;
const MAZDA = specOf('mazda-rx7');

function renderer(w = 320, h = 160): { r: WebGLRenderer; errors: string[] } {
  const r = new WebGLRenderer({ canvas: document.createElement('canvas'), antialias: false });
  r.setSize(w, h, false);
  const errors: string[] = [];
  r.debug.onShaderError = (gl, program, vs, fs) => {
    errors.push(`${gl.getShaderInfoLog(vs) ?? ''}${gl.getShaderInfoLog(fs) ?? ''}${gl.getProgramInfoLog(program) ?? ''}`);
  };
  return { r, errors };
}

function meshesOf(root: Object3D): Mesh[] {
  const out: Mesh[] = [];
  root.traverse((o) => {
    if ((o as Mesh).isMesh) out.push(o as Mesh);
  });
  return out;
}

const colorMeshes = (root: Object3D) => meshesOf(root).filter((m) => (m.material as ShaderMaterial).colorWrite);
const depthMeshes = (root: Object3D) => meshesOf(root).filter((m) => !(m.material as ShaderMaterial).colorWrite);

/** 조향 피벗 넷(앞왼·앞오·뒤왼·뒤오): 루트 바로 아래에서 차체와 메시를 뺀 나머지(실사 모델). */
function pivots(root: Object3D, body: Object3D): Object3D[] {
  return root.children.filter((o) => o !== body && !(o as Mesh).isMesh);
}

/** 차 옆 8m에서 차 전체가 보이는 카메라. */
function sideCamera(): PerspectiveCamera {
  const cam = new PerspectiveCamera(40, 2, 0.1, 200);
  cam.position.set(7, 2.2, 4);
  cam.lookAt(0, 0.6, 0);
  cam.updateMatrixWorld();
  return cam;
}

describe('GhostCar(반투명한 차)', () => {
  it('mazda: 그림자를 드리우지 않고, 색 메시는 고스트 재질 하나를 같이 쓰며 깊이만 쓰는 짝이 먼저 그려진다', async () => {
    const scene = new Scene();
    const ghost = new GhostCar(scene);
    await ghost.show(MAZDA, false);
    const root = ghost.root!;
    expect(root.parent).toBe(scene);

    const all = meshesOf(root);
    expect(all.filter((m) => m.castShadow), '그림자 드리우는 메시').toHaveLength(0);
    expect(all.filter((m) => m.receiveShadow), '그림자 받는 메시').toHaveLength(0);

    const color = colorMeshes(root);
    const depth = depthMeshes(root);
    expect(color.length).toBeGreaterThan(0);
    const mats = new Set(color.map((m) => m.material));
    expect(mats.size, '색 메시 재질 수').toBe(1);
    const mat = color[0]!.material as ShaderMaterial;
    expect(mat.isShaderMaterial).toBe(true);
    expect(mat.transparent).toBe(true);

    // 색 메시마다 같은 지오메트리로 깊이만 쓰는 짝(먼저 그린다) — 차 안쪽 면이 비치지 않게.
    expect(depth).toHaveLength(color.length);
    const depthMat = depth[0]!.material as ShaderMaterial;
    expect(new Set(depth.map((m) => m.material)).size).toBe(1);
    expect(depthMat.colorWrite).toBe(false);
    expect(depthMat.depthWrite).toBe(true);
    for (const m of color) {
      expect(m.renderOrder).toBe(21);
      expect(m.userData['treatAsOpaque']).toBe(true);
      const pre = depth.find((d) => d.geometry === m.geometry && d.parent === m);
      expect(pre, '깊이 짝').toBeDefined();
      expect(pre!.renderOrder).toBe(20);
      expect(pre!.userData['treatAsOpaque']).toBe(true);
    }
    ghost.dispose();
    expect(root.parent).toBeNull();
  }, 60_000);

  it('불투명도를 바꿔도(update 100번) 셰이더 프로그램이 늘지 않고, 그리기 횟수는 가벼운 차 × 2 + 4 이하', async () => {
    const { r, errors } = renderer();
    const cam = sideCamera();

    // 기준: 같은 차의 AI 가벼운 버전
    const liteScene = new Scene();
    const lite = createAiCar(await loadCarTemplate(MAZDA, CAR_MODEL_FITS[MAZDA.id]!), MAZDA, 0xffffff);
    liteScene.add(lite.root);
    r.render(liteScene, cam);
    const liteCalls = r.info.render.calls;
    expect(liteCalls).toBeGreaterThan(0);

    const scene = new Scene();
    const ghost = new GhostCar(scene);
    await ghost.show(MAZDA, false);
    const pose = createGhostPose();
    ghost.update(pose, cam.position, 1 / 60);
    r.render(scene, cam);
    const calls = r.info.render.calls;
    expect(calls, '반투명한 차 그리기 횟수').toBeGreaterThan(0);
    expect(calls, `가벼운 차 ${liteCalls}회`).toBeLessThanOrEqual(liteCalls * 2 + 4);

    const programs = r.info.programs!.length;
    for (let i = 0; i < 100; i++) {
      pose.speed = i * 0.5;
      pose.steer = Math.sin(i) * 0.4;
      pose.brake = i % 3 === 0;
      cam.position.set(0.5 + i * 0.1, 1.5, 1.5);
      cam.lookAt(0, 0.6, 0);
      ghost.headlights = i % 2;
      ghost.update(pose, cam.position, 1 / 60, (i % 10) / 9);
      r.render(scene, cam);
    }
    expect(r.info.programs!.length, '셰이더 프로그램 수').toBe(programs);
    expect(errors).toEqual([]);
    ghost.dispose();
    lite.dispose();
    r.dispose();
  }, 60_000);

  // 겹친 면이 많은 차(맥라렌·AMG)와 정점 색이 RGBA인 유리(BMW)까지.
  it.each(['mazda-rx7', 'mclaren-720s', 'mercedes-amg-gt-black-series', 'bmw-m4-csl'])(
    '%s: 앞면만 보인다 — 반투명한 면 한 겹보다 밝은 픽셀이 거의 없다(깊이 짝을 빼면 겹친 면이 비쳐 많아진다)',
    async (id) => {
      const W = 320;
      const H = 160;
      const { r, errors } = renderer(W, H);
      r.outputColorSpace = LinearSRGBColorSpace;
      const cam = sideCamera();
      const scene = new Scene();
      scene.background = new Color(0);
      const ghost = new GhostCar(scene);
      await ghost.show(specOf(id), false);
      ghost.update(createGhostPose(), cam.position, 1 / 60);
      // 램프 빛은 끈다(한 겹 상한을 재려고).
      const mat = colorMeshes(ghost.root!)[0]!.material as ShaderMaterial;
      mat.uniforms['uLampHead']!.value = 0;
      mat.uniforms['uLampTail']!.value = 0;
      // 한 겹의 상한: 흰빛(≤ 1) × 불투명도(≤ 0.32) — 선형 출력 8비트로 82, 반올림 여유 2.
      const layer = Math.ceil(GHOST_OPACITY * 255) + 2;
      const px = new Uint8Array(W * H * 4);
      const measure = (): { over: number; covered: number } => {
        r.render(scene, cam);
        const gl = r.getContext();
        gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
        let over = 0;
        let covered = 0;
        for (let i = 0; i < px.length; i += 4) {
          const b = px[i + 2]!;
          if (b > 0) covered++;
          if (b > layer) over++;
        }
        return { over, covered };
      };
      const front = measure();
      expect(front.covered, '차가 화면에 그려진다').toBeGreaterThan(W * H * 0.04);
      // 남는 것은 서로 꿰뚫는 부품의 교차선 몇 픽셀뿐(깊이 당김 0.15mm 안쪽).
      expect(front.over / front.covered, `한 겹보다 밝은 픽셀 ${front.over}/${front.covered}`).toBeLessThan(0.004);
      // 시험이 의미가 있는지: 깊이 짝을 빼면 겹친 면(안쪽·뒤쪽)이 비쳐 한 겹보다 밝은 픽셀이 많아진다.
      for (const m of depthMeshes(ghost.root!)) m.visible = false;
      const noDepth = measure();
      expect(noDepth.over / noDepth.covered, `깊이 짝 없이 ${noDepth.over}/${noDepth.covered}`).toBeGreaterThan(0.02);
      expect(errors).toEqual([]);
      ghost.dispose();
      r.dispose();
    },
    60_000,
  );

  it('불투명도: 6m 밖 0.32, 카메라 2m 안이거나 기록이 끝나(fade 0) 사라지면 숨는다', async () => {
    const ghost = new GhostCar(new Scene());
    await ghost.show(MAZDA, false);
    const root = ghost.root!;
    const mat = colorMeshes(root)[0]!.material as ShaderMaterial;
    // 첫 update 전에는 원점에 서 있는 모습을 보이지 않는다.
    expect(root.visible).toBe(false);
    const pose = createGhostPose();
    pose.x = 10;
    ghost.update(pose, new Vector3(10, 1, -8), 1 / 60);
    expect(root.visible).toBe(true);
    expect(mat.uniforms['uOpacity']!.value).toBeCloseTo(GHOST_OPACITY, 6);
    ghost.update(pose, new Vector3(10, 0, -4), 1 / 60, 0.5);
    expect(mat.uniforms['uOpacity']!.value).toBeCloseTo(GHOST_OPACITY * 0.5 * 0.5, 6);
    ghost.update(pose, new Vector3(10, 1, -1.5), 1 / 60);
    expect(root.visible, '카메라 2m 안').toBe(false);
    ghost.update(pose, new Vector3(10, 1, -8), 1 / 60, 0);
    expect(root.visible, '기록 끝').toBe(false);
    ghost.update(pose, new Vector3(10, 1, -8), 1 / 60);
    expect(root.visible).toBe(true);
    ghost.hide();
    expect(root.visible, 'hide').toBe(false);
    ghost.update(pose, new Vector3(10, 1, -8), 1 / 60);
    expect(root.visible, 'hide 뒤 update').toBe(false);
    ghost.dispose();
  }, 60_000);

  it('시간대: 밤에는 흰빛을 낮추고(노출이 올라가도 하얀 차로 뜨지 않게) 날씨대로 전조등을 켠다 — 셰이더는 그대로', async () => {
    const ghost = new GhostCar(new Scene());
    await ghost.show(MAZDA, false);
    const mat = colorMeshes(ghost.root!)[0]!.material as ShaderMaterial;
    const light = () => mat.uniforms['uLight']!.value as number;
    ghost.apply({ time: 'day', headlights: false });
    expect(light()).toBe(1);
    expect(ghost.headlights).toBe(0);
    ghost.apply({ time: 'sunset', headlights: false });
    const sunset = light();
    ghost.apply({ time: 'night', headlights: true });
    expect(light()).toBeLessThan(sunset);
    expect(light()).toBeLessThan(0.5);
    expect(light()).toBeGreaterThan(0.15);
    expect(ghost.headlights).toBe(1);
    expect(colorMeshes(ghost.root!)[0]!.material).toBe(mat);
    ghost.dispose();
  }, 60_000);

  it('자세: 위치·노면 법선·yaw로 놓고, 앞바퀴만 기록된 조향각으로 꺾고, 속도로 바퀴를 굴린다', async () => {
    const ghost = new GhostCar(new Scene());
    await ghost.show(MAZDA, false);
    const root = ghost.root!;
    // 차체 묶음은 루트의 첫 자식(createAiCar·buildCar 모두).
    const body = root.children[0]!;
    const pose = createGhostPose();
    Object.assign(pose, { x: 3, y: 1.2, z: -5, yaw: Math.PI / 2, steer: 0.2, speed: 5, bodyPitch: 0.03, bodyRoll: -0.02 });
    const cam = new Vector3(20, 3, 0);
    ghost.update(pose, cam, 0.05);
    expect(root.position.toArray()).toEqual([3, 1.2, -5]);
    const fwd = new Vector3(0, 0, 1).applyQuaternion(root.quaternion);
    expect(fwd.x).toBeCloseTo(1, 5);
    expect(fwd.z).toBeCloseTo(0, 5);
    expect(body.rotation.x).toBeCloseTo(-0.03, 6);
    expect(body.rotation.z).toBeCloseTo(-0.02, 6);

    const groups = pivots(root, body);
    expect(groups).toHaveLength(4);
    expect(groups[0]!.rotation.y).toBeCloseTo(0.2, 6);
    expect(groups[1]!.rotation.y).toBeCloseTo(0.2, 6);
    expect(groups[2]!.rotation.y).toBe(0);
    expect(groups[3]!.rotation.y).toBe(0);
    const spin0 = groups[0]!.children[0]!.rotation.x;
    expect(spin0).toBeGreaterThan(0);
    ghost.update(pose, cam, 0.05);
    // 같은 속도로 한 번 더: 같은 각만큼 더 돈다(5 m/s × 0.05 s / 반지름).
    expect(groups[0]!.children[0]!.rotation.x).toBeCloseTo(spin0 * 2, 5);
    // 서스펜션은 움직이지 않는다: 바퀴 높이는 그대로.
    const y0 = groups[0]!.position.y;
    ghost.update(pose, cam, 0.05);
    expect(groups[0]!.position.y).toBe(y0);

    // 비탈: 노면 법선 쪽으로 기운다.
    Object.assign(pose, { yaw: 0, nx: 0.2, nz: 0, ny: Math.sqrt(1 - 0.04) });
    ghost.update(pose, cam, 0.05);
    const up = new Vector3(0, 1, 0).applyQuaternion(root.quaternion);
    expect(up.x).toBeCloseTo(0.2, 5);
    ghost.dispose();
  }, 60_000);

  it('같은 차를 다시 보이면 모델을 그대로 쓰고, 다른 차면 바꾼다', async () => {
    const scene = new Scene();
    const ghost = new GhostCar(scene);
    await ghost.show(MAZDA, false);
    const first = ghost.root!;
    ghost.hide();
    await ghost.show(MAZDA, false);
    expect(ghost.root).toBe(first);
    const mat = colorMeshes(first)[0]!.material;

    await ghost.show(specOf('audi-r8-v10'), false);
    expect(ghost.root).not.toBe(first);
    expect(first.parent).toBeNull();
    expect(ghost.root!.parent).toBe(scene);
    // 재질(셰이더)은 차가 바뀌어도 같은 것을 쓴다.
    expect(colorMeshes(ghost.root!)[0]!.material).toBe(mat);
    ghost.dispose();
  }, 60_000);

  it('나중에 부른 show가 이긴다(먼저 받던 차가 늦게 와도 끼어들지 않는다)', async () => {
    const scene = new Scene();
    const ghost = new GhostCar(scene);
    const a = ghost.show(specOf('bmw-m4-csl'), false);
    const b = ghost.show(MAZDA, false);
    await Promise.all([a, b]);
    expect(ghost.root!.name).toContain('mazda-rx7');
    expect(scene.children.filter((o) => o.name.startsWith('car:'))).toHaveLength(1);
    ghost.dispose();
  }, 60_000);

  it('실사 모델이 없는 차는 직접 만든 차(인스턴스 바퀴)로 — 셰이더 오류 없이 그려지고 바퀴도 짝이 있다', async () => {
    const { r, errors } = renderer();
    const cam = sideCamera();
    const scene = new Scene();
    scene.background = new Color(0);
    const ghost = new GhostCar(scene);
    await ghost.show({ ...MAZDA, id: 'ghost-test-procedural' }, false);
    const root = ghost.root!;
    const color = colorMeshes(root);
    expect(new Set(color.map((m) => m.material)).size).toBe(1);
    const instanced = color.filter((m) => (m as Mesh & { isInstancedMesh?: boolean }).isInstancedMesh);
    expect(instanced.length, '인스턴스 바퀴').toBeGreaterThan(0);
    for (const m of instanced) {
      const pre = depthMeshes(root).find((d) => d.parent === m)! as Mesh & { instanceMatrix?: unknown };
      expect(pre.instanceMatrix, '깊이 짝이 같은 인스턴스 행렬을 쓴다').toBe((m as Mesh & { instanceMatrix?: unknown }).instanceMatrix);
    }
    ghost.update(createGhostPose(), cam.position, 1 / 60);
    r.render(scene, cam);
    expect(errors).toEqual([]);
    ghost.dispose();
    r.dispose();
  }, 60_000);
});
