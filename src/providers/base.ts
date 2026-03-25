export interface EvaluationResult {
  score: number;
  recommendation: 'PASS' | 'REVIEW' | 'REJECT';
  summary: string;
  signals: string[];
}

export interface LLMProvider {
  evaluate(systemPrompt: string, userPrompt: string): Promise<string>;
}

export const DEFAULT_MODELS: Record<string, string> = {
  anthropic: 'claude-sonnet-4-20250514',
  openai: 'gpt-4o-mini',
  gemini: 'gemini-2.0-flash',
};

export function parseEvaluationResponse(
  raw: string,
  passThreshold: number,
  rejectThreshold: number
): EvaluationResult {
  // Extract JSON from response (handle markdown code blocks)
  let jsonStr = raw;
  const jsonMatch = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (jsonMatch) {
    jsonStr = jsonMatch[1].trim();
  } else {
    // Try to find raw JSON object
    const objMatch = raw.match(/\{[\s\S]*\}/);
    if (objMatch) {
      jsonStr = objMatch[0];
    }
  }

  const parsed = JSON.parse(jsonStr);

  const score = Math.max(0, Math.min(100, Math.round(Number(parsed.score))));

  let recommendation: 'PASS' | 'REVIEW' | 'REJECT';
  if (score >= passThreshold) {
    recommendation = 'PASS';
  } else if (score <= rejectThreshold) {
    recommendation = 'REJECT';
  } else {
    recommendation = 'REVIEW';
  }

  return {
    score,
    recommendation,
    summary: String(parsed.summary || 'No summary provided.'),
    signals: Array.isArray(parsed.signals)
      ? parsed.signals.map(String)
      : [],
  };
}
