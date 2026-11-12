import { Box3, CylinderGeometry, Group, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { axleOf, insideWheel, isCaliper, isSteerPose, preciseBox, turnAboutY, unsteerAngle } from './wheelFit';

const DEG = Math.PI / 180;
const Y = new Vector3(0, 1, 0);

/** 타이어 모양(축 = x, 지름 0.7m, 폭 0.3m). */
function tire(): Mesh {
  return new Mesh(new CylinderGeometry(0.35, 0.35, 0.3, 48, 1).rotateZ(Math.PI / 2), new MeshBasicMaterial());
}

/** 메시 정점(월드 좌표)을 x, y, z 순서로 늘어놓은 배열. */
function points(mesh: Mesh): number[] {
  mesh.updateWorldMatrix(true, false);
  const pos = mesh.geometry.getAttribute('position');
  const v = new Vector3();
  const out: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
    out.push(v.x, v.y, v.z);
  }
  return out;
}

describe('preciseBox(정점으로 잰 경계상자)', () => {
  it('축 둘레로 돌려 놓은 바퀴도 실제 크기 그대로 잰다(three 기본은 상자 모서리를 돌려 부풀린다)', () => {
    const t = tire();
    t.position.set(0.8, 0.35, 1.3);
    t.rotation.x = 40 * DEG;
    t.updateMatrixWorld(true);
    const loose = new Box3().setFromObject(t).getSize(new Vector3());
    const size = preciseBox([t]).getSize(new Vector3());
    expect(loose.y).toBeGreaterThan(0.95);
    expect(size.x).toBeCloseTo(0.3, 3);
    expect(size.y).toBeCloseTo(0.7, 2);
    expect(size.z).toBeCloseTo(0.7, 2);
    expect(preciseBox([t]).min.y).toBeCloseTo(0, 2);
  });

  it('여러 부품·자식 메시를 모두 아우른다', () => {
    const g = new Group();
    const a = tire();
    const b = tire();
    b.position.z = 2;
    g.add(a, b);
    g.position.x = 1;
    g.updateMatrixWorld(true);
    const box = preciseBox([g]);
    expect(box.min.x).toBeCloseTo(0.85, 3);
    expect(box.max.z).toBeCloseTo(2.35, 2);
  });
});

describe('axleOf(바퀴 축 방향)', () => {
  it('똑바로 선 바퀴의 축은 가로(x)', () => {
    const a = axleOf(points(tire()));
    expect(Math.abs(a.x)).toBeCloseTo(1, 6);
  });

  it('15° 꺾인 바퀴는 축도 15° 돌아가 있다(축 둘레로 얼마나 굴렀든 상관없이)', () => {
    const t = tire();
    t.rotation.set(1.1, 15 * DEG, 0, 'YXZ');
    t.position.set(0.8, 0.35, 1.3);
    const a = axleOf(points(t));
    // Y축으로 +15° 돌리면 (1,0,0) → (cos, 0, −sin)
    expect(Math.abs(a.dot(new Vector3(Math.cos(15 * DEG), 0, -Math.sin(15 * DEG))))).toBeCloseTo(1, 6);
  });
});

describe('unsteerAngle(꺾인 바퀴를 펴는 Y축 회전각)', () => {
  it('그 각만큼 Y축으로 돌리면 축이 가로축과 나란해진다(차가 z로 길 때 가로 = x, x로 길 때 가로 = z)', () => {
    for (const deg of [15, -15, 4, -30]) {
      const alongZ = new Vector3(1, 0, 0).applyAxisAngle(Y, deg * DEG);
      for (const axle of [alongZ, alongZ.clone().negate()]) {
        const a = unsteerAngle(axle, true);
        expect(Math.abs(a)).toBeCloseTo(Math.abs(deg) * DEG, 9);
        expect(Math.abs(axle.clone().applyAxisAngle(Y, a).x)).toBeCloseTo(1, 9);
      }
      const alongX = new Vector3(0, 0, 1).applyAxisAngle(Y, deg * DEG);
      expect(Math.abs(alongX.clone().applyAxisAngle(Y, unsteerAngle(alongX, false)).z)).toBeCloseTo(1, 9);
    }
  });

  it('캠버(축이 위아래로 기운 것)는 조향각에 들어가지 않는다', () => {
    expect(unsteerAngle(new Vector3(Math.cos(3 * DEG), Math.sin(3 * DEG), 0), true)).toBeCloseTo(0, 9);
  });
});

describe('isSteerPose(바퀴를 꺾은 채 만든 모델인가)', () => {
  it('한 축의 두 바퀴가 같은 쪽으로 뚜렷이 꺾여 있으면 그렇다', () => {
    expect(isSteerPose(15.06 * DEG, 15.09 * DEG)).toBe(true);
    expect(isSteerPose(-12 * DEG, -16 * DEG)).toBe(true);
  });

  it('작은 각·서로 반대쪽(토, 측정 잡음)은 아니다', () => {
    expect(isSteerPose(0.04 * DEG, 0.04 * DEG)).toBe(false);
    expect(isSteerPose(1.7 * DEG, 1.7 * DEG)).toBe(false);
    // 부가티: 바퀴에 묶인 부품이 대칭이 아니라 축이 몇 도 흔들려 잡히지만 좌우가 반대쪽이다.
    expect(isSteerPose(-3.6 * DEG, 4.8 * DEG)).toBe(false);
    expect(isSteerPose(15 * DEG, 0.5 * DEG)).toBe(false);
  });
});

describe('turnAboutY(부품을 한 점을 지나는 수직축 둘레로 돌리기)', () => {
  it('부모에 회전·배율이 있어도 월드에서 그 점 둘레로 돈다: 꺾인 바퀴가 제자리에서 펴진다', () => {
    const parent = new Group();
    parent.rotation.set(-Math.PI / 2, 0.3, 0);
    parent.scale.setScalar(0.01);
    parent.position.set(0.2, 0.1, -0.4);
    const t = tire();
    parent.add(t);
    parent.updateMatrixWorld(true);
    // 월드에서 (0.8, 0.35, 1.3)에 15° 꺾여 서 있게 놓는다.
    const world = new Group();
    world.position.set(0.8, 0.35, 1.3);
    world.rotation.set(0.7, 15 * DEG, 0, 'YXZ');
    world.updateMatrixWorld(true);
    world.add(t);
    parent.attach(t);
    const center = preciseBox([t]).getCenter(new Vector3());
    const yaw = unsteerAngle(axleOf(points(t)), true);
    expect(Math.abs(yaw)).toBeCloseTo(15 * DEG, 6);
    turnAboutY(t, center, yaw);
    const box = preciseBox([t]);
    expect(box.getCenter(new Vector3()).distanceTo(center)).toBeLessThan(1e-4);
    expect(box.getSize(new Vector3()).x).toBeCloseTo(0.3, 3);
    expect(Math.abs(axleOf(points(t)).x)).toBeCloseTo(1, 6);
  });
});

describe('insideWheel(타이어 원통 안에 든 부품인가)', () => {
  // AMG GT 블랙 시리즈 앞왼쪽 타이어(모델 좌표): 반지름 0.356, 폭 절반 0.218
  const wheel = { radius: 0.356, halfWidth: 0.218 };
  it('림·브레이크 디스크는 바퀴 부품', () => {
    expect(insideWheel({ radial: 0.01, lateral: 0.003, diameter: 0.576 }, wheel)).toBe(true);
    expect(insideWheel({ radial: 0.0, lateral: 0.0, diameter: 0.374 }, wheel)).toBe(true);
  });

  it('바퀴 위 펜더 통풍구(중심이 타이어 바깥쪽)·차체처럼 큰 부품은 아니다', () => {
    // 펜더 루버: 중심이 바퀴 중심에서 위로 0.34, 뒤로 0.17
    expect(insideWheel({ radial: 0.383, lateral: 0.025, diameter: 0.774 }, wheel)).toBe(false);
    expect(insideWheel({ radial: 0.1, lateral: 0.1, diameter: 2.0 }, wheel)).toBe(false);
    expect(insideWheel({ radial: 0.05, lateral: 0.5, diameter: 0.3 }, wheel)).toBe(false);
  });

  it('부풀려 잰 반지름(0.507)이면 펜더 통풍구까지 딸려 온다 → 정점으로 잰 크기를 써야 한다', () => {
    expect(insideWheel({ radial: 0.383, lateral: 0.025, diameter: 0.774 }, { radius: 0.507, halfWidth: 0.267 })).toBe(true);
  });
});

describe('isCaliper(돌지 않는 브레이크 캘리퍼 재질인가)', () => {
  it('철자가 caliper든 calliper든 캘리퍼', () => {
    expect(isCaliper('etk_calipers_ttsport')).toBe(true);
    expect(isCaliper('Calip_Col')).toBe(true);
    expect(isCaliper('BMW_M4CSLRewardRecycled_2022_CallipersCalliperA_Zone_Material')).toBe(true);
    expect(isCaliper('SCalliperGloss_Material1')).toBe(true);
    expect(isCaliper('R8CalliperExotic6_Front_LSG3')).toBe(true);
  });

  it('휠·디스크·타이어는 아니다', () => {
    expect(isCaliper('BMW_M4CSLRewardRecycled_2022_Wheel1A_3D_3DWheel1A_Material')).toBe(false);
    expect(isCaliper('etk_brakedisc_carbon_ttsport')).toBe(false);
    expect(isCaliper('mazdaM_Rim_Main_Max1')).toBe(false);
  });
});
