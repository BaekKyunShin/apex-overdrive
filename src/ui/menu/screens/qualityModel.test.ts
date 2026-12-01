import { describe, expect, it } from 'vitest';
import { qualityPromptText } from './qualityModel';

describe('qualityPromptText', () => {
  it('높음 → 중간', () => {
    expect(qualityPromptText('high', 'medium')).toEqual({
      title: '그래픽 품질',
      lines: ['이 PC에서는 지금 품질(높음)로 달리면 화면이 끊길 수 있습니다.', "'중간'으로 낮추면 부드럽게 달릴 수 있습니다."],
      note: '설정에서 언제든 다시 바꿀 수 있습니다.',
      lower: '중간으로 낮추고 출발',
      keep: '그대로 출발',
    });
  });
  it('중간 → 낮음', () => {
    const t = qualityPromptText('medium', 'low');
    expect(t.lines[0]).toContain('지금 품질(중간)');
    expect(t.lower).toBe('낮음으로 낮추고 출발');
  });
});
