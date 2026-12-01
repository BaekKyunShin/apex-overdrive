import type { QualityLevel } from '../../../render/core/quality';
import { QUALITY_CHOICES } from '../model';

/** 품질 안내 화면 글자(설정 화면과 같은 단계 이름). '중간'·'낮음'은 받침이 있어 조사는 '으로'. */
export interface QualityPromptText {
  title: string;
  lines: readonly [string, string];
  note: string;
  /** 주 행동: 낮추고 출발. */
  lower: string;
  keep: string;
}

function levelName(level: QualityLevel): string {
  return QUALITY_CHOICES.find((c) => c.value === level)!.label;
}

export function qualityPromptText(current: QualityLevel, advice: QualityLevel): QualityPromptText {
  const now = levelName(current);
  const to = levelName(advice);
  return {
    title: '그래픽 품질',
    lines: [`이 PC에서는 지금 품질(${now})로 달리면 화면이 끊길 수 있습니다.`, `'${to}'으로 낮추면 부드럽게 달릴 수 있습니다.`],
    note: '설정에서 언제든 다시 바꿀 수 있습니다.',
    lower: `${to}으로 낮추고 출발`,
    keep: '그대로 출발',
  };
}
