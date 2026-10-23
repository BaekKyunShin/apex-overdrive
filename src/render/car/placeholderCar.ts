import { BoxGeometry, Color, CylinderGeometry, Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial } from 'three';
import type { CarSpec } from '../../sim/vehicle/types';
import type { CarModel } from './carView';

/** M1 임시 차량: 상자 차체 + 원통 바퀴. M3에서 실제 모델로 교체한다. */
export function buildPlaceholderCar(spec: CarSpec, paint: string): CarModel {
  const d = spec.dims;
  const root = new Group();
  const body = new Group();
  root.add(body);

  const paintMat = new MeshPhysicalMaterial({ color: new Color(paint), metalness: 0.6, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.05 });
  const darkMat = new MeshStandardMaterial({ color: 0x0b0c0e, roughness: 0.6 });
  const glassMat = new MeshPhysicalMaterial({ color: 0x0a0f16, metalness: 0.1, roughness: 0.05, clearcoat: 1 });
  const brakeLight = new MeshStandardMaterial({ color: 0x300000, emissive: new Color(1, 0.02, 0.02), emissiveIntensity: 1.2 });
  const headLight = new MeshStandardMaterial({ color: 0xffffff, emissive: new Color(1, 0.95, 0.85), emissiveIntensity: 2 });
  const tireMat = new MeshStandardMaterial({ color: 0x111111, roughness: 0.9 });
  const rimMat = new MeshStandardMaterial({ color: 0xb8bcc4, metalness: 1, roughness: 0.25 });

  const r = d.wheelRadius;
  const lower = new Mesh(new BoxGeometry(d.width * 0.98, d.height * 0.42, d.length), paintMat);
  lower.position.y = r * 0.55 + d.height * 0.21;
  const cabin = new Mesh(new BoxGeometry(d.width * 0.78, d.height * 0.36, d.length * 0.45), glassMat);
  cabin.position.set(0, r * 0.55 + d.height * 0.6, spec.layout === 'FR' ? -d.length * 0.08 : d.length * 0.02);
  const tail = new Mesh(new BoxGeometry(d.width * 0.86, 0.07, 0.04), brakeLight);
  tail.position.set(0, lower.position.y + d.height * 0.12, -d.length / 2 - 0.01);
  const head = new Mesh(new BoxGeometry(d.width * 0.8, 0.06, 0.04), headLight);
  head.position.set(0, lower.position.y + d.height * 0.08, d.length / 2 + 0.01);
  const splitter = new Mesh(new BoxGeometry(d.width * 0.95, 0.05, 0.3), darkMat);
  splitter.position.set(0, r * 0.45, d.length / 2 - 0.15);
  for (const m of [lower, cabin, tail, head, splitter]) {
    m.castShadow = true;
    body.add(m);
  }

  const wheels = [];
  const tireGeo = new CylinderGeometry(r, r, 0.28, 28);
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new CylinderGeometry(r * 0.66, r * 0.66, 0.29, 20);
  rimGeo.rotateZ(Math.PI / 2);
  const a = d.wheelbase * (1 - spec.weightFront);
  const b = d.wheelbase * spec.weightFront;
  for (const [x, z] of [
    [d.trackFront / 2, a],
    [-d.trackFront / 2, a],
    [d.trackRear / 2, -b],
    [-d.trackRear / 2, -b],
  ] as const) {
    const w = new Group();
    w.position.set(x, r, z);
    const tire = new Mesh(tireGeo, tireMat);
    tire.castShadow = true;
    const rim = new Mesh(rimGeo, rimMat);
    const spoke = new Mesh(new BoxGeometry(0.3, r * 1.2, 0.08), rimMat);
    w.add(tire, rim, spoke);
    root.add(w);
    wheels.push(w);
  }
  return { root, body, wheels, brakeLight, headLight, materials: [paintMat, darkMat, glassMat, brakeLight, headLight, tireMat, rimMat] };
}
