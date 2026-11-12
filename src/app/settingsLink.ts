import type { SaveStore } from '../save/store';
import type { AssistLevel } from '../sim/vehicle/assistLevels';

/** 저장된 설정을 받아 적용하는 쪽(게임). */
export interface SettingsTarget {
  /** 소리 크기(0~1). */
  setVolume(volume: number): void;
  setAssistLevel(level: AssistLevel): void;
}

/**
 * 저장된 설정(소리 크기·주행 보조)을 게임에 잇는다: 연결하는 순간 한 번, 그 뒤로는 값이 바뀔 때마다 적용한다.
 * 설정 화면은 저장만 하므로(`save.update`) 여기서 저장소의 변경을 듣는다. 돌려주는 함수를 부르면 연결을 끊는다.
 * 그래픽 품질은 게임을 켤 때 한 번만 읽는다(`App.ts` launchFor).
 */
export function linkSettings(save: SaveStore, target: SettingsTarget): () => void {
  let volume = save.data.settings.volume;
  let assists = save.data.settings.assists;
  target.setVolume(volume);
  target.setAssistLevel(assists);
  return save.subscribe((d) => {
    const s = d.settings;
    if (s.volume !== volume) target.setVolume((volume = s.volume));
    if (s.assists !== assists) target.setAssistLevel((assists = s.assists));
  });
}
