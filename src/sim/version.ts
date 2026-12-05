/**
 * 물리 버전: 차량 물리·충돌·진행 판정, 또는 주행에 닿는 트랙·차 데이터(트랙 모양·차 스펙)를 바꾸면 하나 올린다.
 * 기록 도전 기록에 같이 저장한다 — 반투명한 차는 움직임으로 재생하므로 버전이 달라도 보이고,
 * 화면에는 「업데이트 전 기록」만 작게 쓴다. 온라인 기록판(1-b)은 같은 버전의 조작 기록만 검증한다.
 * `src/sim/race/soloGolden.test.ts`(기록 도전 기준값)나 `src/data/handling.slow.test.ts`가 깨지면
 * (물리나 데이터가 바뀌었다는 뜻) 여기도 올리고 기준값을 다시 만든다:
 * `UPDATE_SOLO_GOLDEN=1 npx vitest run --project unit src/sim/race/soloGolden.test.ts`
 */
export const SIM_VERSION = 1;
