/** three 렌더 목록 항목에서 불투명 정렬에 쓰는 값. */
export interface SortItem {
  groupOrder: number;
  renderOrder: number;
  /** 카메라 기준 깊이(경계구 중심, 작을수록 가깝다). */
  z: number;
  id: number;
}

/**
 * 불투명 물체 그리기 순서: 가까운 것부터(그룹 순서·renderOrder는 three 규칙 그대로).
 * three 기본(`painterSortStable`)은 재질 번호를 깊이보다 먼저 본다. 앞→뒤로 그리면 깊이 시험이 가려질 픽셀의 셰이딩을 건너뛸 수 있다.
 * 게임에는 쓰지 않는다: 이 맥(애플 GPU — 하드웨어가 가려진 픽셀을 미리 걸러낸다)에서 상한 없는 프레임 간격이 줄지 않았다(설계 3-4절 ⑤).
 * 성능 실험실 스위치 `depthsort`가 다른 GPU에서 다시 잴 때 쓴다.
 */
export function frontToBack(a: SortItem, b: SortItem): number {
  return a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder || a.z - b.z || a.id - b.id;
}
