export type AiThinkingLevel = 'minimal' | 'low' | 'medium' | 'high' | 'xhigh';

export const DEFAULT_AI_THINKING_LEVEL: AiThinkingLevel = 'high';

export const VALID_THINKING_LEVELS: ReadonlySet<string> = new Set<AiThinkingLevel>([
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
]);

const GEMINI_4_HYDROGEN_LEVELS: readonly AiThinkingLevel[] = [
  'low',
  'medium',
  'high',
  'xhigh',
];

const GEMINI_35_FLASH_LITE_LEVELS: readonly AiThinkingLevel[] = [
  'minimal',
  'low',
  'medium',
  'high',
];

const GEMINI_31_PRO_LEVELS: readonly AiThinkingLevel[] = ['low', 'medium', 'high'];

export function getSupportedThinkingLevelsForModel(modelId: string): readonly AiThinkingLevel[] {
  const normalized = modelId.trim();
  switch (normalized) {
    case 'gemini-4-hydrogen':
    case 'gemini-3.8-flash':
    case 'gemini-flash-latest':
    case 'gemini-4-neon':
      return GEMINI_4_HYDROGEN_LEVELS;
    case 'gemini-3.5-flash-lite':
    case 'gemini-3.1-flash-lite':
      return GEMINI_35_FLASH_LITE_LEVELS;
    case 'gemini-3.1-pro-preview':
      return GEMINI_31_PRO_LEVELS;
    default:
      return GEMINI_31_PRO_LEVELS;
  }
}

export function resolveThinkingLevelForModel(
  modelId: string,
  requested?: string | null
): AiThinkingLevel {
  const supported = getSupportedThinkingLevelsForModel(modelId);
  const candidate = typeof requested === 'string' ? requested.trim().toLowerCase() : '';
  if (candidate && (supported as readonly string[]).includes(candidate)) {
    return candidate as AiThinkingLevel;
  }
  if (candidate === 'xhigh') {
    return supported.includes('high') ? 'high' : supported[supported.length - 1] ?? 'high';
  }
  if (candidate === 'minimal') {
    return supported.includes('low') ? 'low' : supported[0] ?? 'low';
  }
  if (supported.includes(DEFAULT_AI_THINKING_LEVEL)) {
    return DEFAULT_AI_THINKING_LEVEL;
  }
  return supported[supported.length - 1] ?? 'high';
}
