import { BoxGeometry, Group, InstancedMesh, Mesh, MeshBasicMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { meshPaths, parseOffList, parseSwitch } from './labSwitch';

describe('parseSwitch', () => {
  it('패스 이름은 패스 스위치', () => {
    expect(parseSwitch('shadow')).toEqual({ kind: 'pass', name: 'shadow' });
    expect(parseSwitch('probe')).toEqual({ kind: 'pass', name: 'probe' });
  });

  it('hide:는 경로 정규식(대소문자 무시)', () => {
    const s = parseSwitch('hide:venue:crowd|street-trees');
    expect(s?.kind).toBe('hide');
    if (s?.kind !== 'hide') throw new Error();
    expect(s.pattern.test('track:coast/city/VENUE:crowd')).toBe(true);
    expect(s.pattern.test('track:coast/city/street-trees')).toBe(true);
    expect(s.pattern.test('track:coast/city/ocean')).toBe(false);
  });

  it('모르는 이름·잘못된 정규식은 undefined', () => {
    expect(parseSwitch('nope')).toBeUndefined();
    expect(parseSwitch('hide:(')).toBeUndefined();
    expect(parseSwitch('hide:')).toBeUndefined();
  });
});

describe('parseOffList', () => {
  it('주소의 off= 목록(쉼표)을 스위치로, 모르는 것은 따로', () => {
    const r = parseOffList('?track=city&off=shadow,probe,bogus,hide:ocean');
    expect(r.switches.map((s) => (s.kind === 'pass' ? s.name : s.source))).toEqual(['shadow', 'probe', 'hide:ocean']);
    expect(r.unknown).toEqual(['bogus']);
  });

  it('off가 없으면 빈 목록', () => {
    expect(parseOffList('?track=city')).toEqual({ switches: [], unknown: [] });
  });
});

describe('meshPaths', () => {
  it('조상 이름을 이어 경로를 만들고, 이름 없는 메시는 부모 안 번호·재질 종류로 부른다', () => {
    const root = new Group();
    root.name = 'track:coast';
    const city = new Group();
    city.name = 'city';
    root.add(city);
    const named = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
    named.name = 'ocean';
    const anon = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 3);
    city.add(named, anon);
    const paths = meshPaths(root);
    expect(paths.get(named)).toBe('track:coast/city/ocean');
    expect(paths.get(anon)).toBe('track:coast/city/#1:MeshBasicMaterial');
  });
});
