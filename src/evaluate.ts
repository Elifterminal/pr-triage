import { LLMProvider, EvaluationResult, DEFAULT_MODELS, parseEvaluationResponse } from './providers/base';
import { AnthropicProvider } from './providers/anthropic';
import { OpenAIProvider } from './providers/openai';
import { PRContext } from './github';
import { truncateDiff } from './utils';

export interface EvalSettings {
  apiKey: string;
  provider: string;
  model: string;
  passThreshold: number;
  rejectThreshold: number;
  maxDiffSize: number;
}

const SYSTEM_PROMPT = `You are PR Triage, an expert code reviewer that helps open source maintainers quickly assess whether a pull request is worth their time. You evaluate PRs objectively based on code quality, relevance, and effort signals.

You always respond with valid JSON matching this exact schema:
{
  "score": <number 0-100>,
  "summary": "<2-3 sentences explaining your assessment>",
  "signals": ["<signal 1>", "<signal 2>", ...]
}

Scoring guide:
- 80-100: High-quality PR that clearly addresses the issue, follows repo patterns, appropriate scope
- 40-79: Potentially useful but has concerns — needs human judgment
- 0-39: Low-effort, off-topic, spam-like, or fundamentally flawed

Signal detection (check for ALL that apply):
POSITIVE signals: Tests included, follows existing code style, addresses linked issue directly, clear commit messages, appropriate scope, documentation updated when needed
NEGATIVE signals: README-only change on a code issue, cosmetic-only changes, massive unrelated refactoring, no linked issue, copy-pasted boilerplate with no customization, changes to files unrelated to the issue, single-line changes that don't fix anything meaningful, suspicious patterns (credential-like strings, binary files)

Be fair but efficient. Maintainers are busy — your job is to save their time on obvious spam while surfacing good contributions. Respond with JSON only, no markdown fences.`;

function buildUserPrompt(ctx: PRContext, maxDiffSize: number): string {
  const issueSection = ctx.linkedIssues.length > 0
    ? ctx.linkedIssues.map((i) =>
      `### Issue #${i.number}: ${i.title}\n${i.body.substring(0, 2000)}`
    ).join('\n\n')
    : 'No linked issue found. This is a negative signal unless the PR is self-evident.';

  const contributingSection = ctx.repo.contributing
    ? `Contributing guidelines (excerpt):\n${ctx.repo.contributing.substring(0, 500)}`
    : 'No CONTRIBUTING.md found.';

  const filesSummary = ctx.files
    .map((f) => `- ${f.filename} (${f.status}, +${f.additions}/-${f.deletions})`)
    .join('\n');

  const diff = truncateDiff(ctx.diff, maxDiffSize);

  return `Evaluate this pull request:

## PR Title
${ctx.pr.title}

## PR Author
${ctx.pr.author}

## PR Description
${ctx.pr.body || '(No description provided — this is a negative signal)'}

## Linked Issues
${issueSection}

## Repository Context
- Language: ${ctx.repo.language || 'Unknown'}
- Description: ${ctx.repo.description || 'None'}
- ${contributingSection}

## Files Changed (${ctx.files.length} files)
${filesSummary}

## Diff
${diff}

## Analysis Required
1. Does the diff actually address the linked issue? Compare what the issue asks for vs what the code changes do.
2. Is the scope appropriate? (Not too large, not trivially small for the issue)
3. Does the code follow patterns visible in the diff context? (Naming, structure, style)
4. Are there low-effort/spam signals? (README-only, cosmetic-only, AI boilerplate)
5. Is anything suspicious? (Unrelated file changes, binary additions, credential-like strings)

Respond with JSON only.`;
}

function createProvider(settings: EvalSettings): LLMProvider {
  const model = settings.model || DEFAULT_MODELS[settings.provider] || DEFAULT_MODELS.anthropic;

  switch (settings.provider) {
    case 'anthropic':
      return new AnthropicProvider(settings.apiKey, model);
    case 'openai':
      return new OpenAIProvider(settings.apiKey, model);
    default:
      throw new Error(
        `Unsupported provider: "${settings.provider}". Supported: anthropic, openai`
      );
  }
}

export async function evaluatePR(
  ctx: PRContext,
  settings: EvalSettings
): Promise<EvaluationResult> {
  const provider = createProvider(settings);
  const userPrompt = buildUserPrompt(ctx, settings.maxDiffSize);
  const raw = await provider.evaluate(SYSTEM_PROMPT, userPrompt);

  try {
    return parseEvaluationResponse(raw, settings.passThreshold, settings.rejectThreshold);
  } catch {
    // If parsing fails, return a safe fallback
    return {
      score: 50,
      recommendation: 'REVIEW',
      summary: 'PR Triage could not parse the LLM response. Manual review recommended.',
      signals: ['evaluation-parse-error'],
    };
  }
}
