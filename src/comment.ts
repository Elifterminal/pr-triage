import * as github from '@actions/github';
import { EvaluationResult } from './providers/base';

type Octokit = ReturnType<typeof github.getOctokit>;

const COMMENT_MARKER = '<!-- pr-triage-bot -->';

function getScoreEmoji(recommendation: string): string {
  switch (recommendation) {
    case 'PASS': return '\u2705';
    case 'REVIEW': return '\u26A0\uFE0F';
    case 'REJECT': return '\u274C';
    default: return '\u2753';
  }
}

function getScoreBar(score: number): string {
  const filled = Math.round(score / 5);
  const empty = 20 - filled;
  return '\u2588'.repeat(filled) + '\u2591'.repeat(empty);
}

function getRecommendationLabel(rec: string): string {
  switch (rec) {
    case 'PASS': return 'Worth reviewing';
    case 'REVIEW': return 'Needs human judgment';
    case 'REJECT': return 'Likely not worth reviewing';
    default: return 'Unknown';
  }
}

export function formatComment(result: EvaluationResult): string {
  const emoji = getScoreEmoji(result.recommendation);
  const bar = getScoreBar(result.score);
  const label = getRecommendationLabel(result.recommendation);

  const positiveSignals = result.signals.filter((s) =>
    !s.toLowerCase().includes('no ') &&
    !s.toLowerCase().includes('missing') &&
    !s.toLowerCase().includes('spam') &&
    !s.toLowerCase().includes('cosmetic') &&
    !s.toLowerCase().includes('unrelated') &&
    !s.toLowerCase().includes('error')
  );
  const negativeSignals = result.signals.filter(
    (s) => !positiveSignals.includes(s)
  );

  let signalsSection = '';
  if (result.signals.length > 0) {
    signalsSection = `\n<details>\n<summary>Detected Signals</summary>\n\n`;
    if (positiveSignals.length > 0) {
      signalsSection += positiveSignals.map((s) => `- \u2705 ${s}`).join('\n') + '\n';
    }
    if (negativeSignals.length > 0) {
      signalsSection += negativeSignals.map((s) => `- \u26A0\uFE0F ${s}`).join('\n') + '\n';
    }
    signalsSection += `\n</details>`;
  }

  return `${COMMENT_MARKER}
## ${emoji} PR Triage — ${result.recommendation}

**Score:** \`${result.score}/100\` ${bar}
**Verdict:** ${label}

${result.summary}
${signalsSection}

---
<sub>Evaluated by <a href="https://github.com/Elifterminal/pr-triage">PR Triage</a> — AI-powered PR evaluation. Maintainers make the final call.</sub>`;
}

export async function postOrUpdateComment(
  client: Octokit,
  prNumber: number,
  result: EvaluationResult
): Promise<void> {
  const { owner, repo } = github.context.repo;
  const body = formatComment(result);

  // Check for existing PR Triage comment
  const comments = await client.paginate(
    client.rest.issues.listComments,
    { owner, repo, issue_number: prNumber, per_page: 100 }
  );

  const existing = comments.find(
    (c) => c.body?.includes(COMMENT_MARKER)
  );

  if (existing) {
    await client.rest.issues.updateComment({
      owner,
      repo,
      comment_id: existing.id,
      body,
    });
  } else {
    await client.rest.issues.createComment({
      owner,
      repo,
      issue_number: prNumber,
      body,
    });
  }
}
