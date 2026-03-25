import * as core from '@actions/core';
import * as github from '@actions/github';
import { gatherPRContext } from './github';
import { evaluatePR, EvalSettings } from './evaluate';
import { postOrUpdateComment } from './comment';

async function run(): Promise<void> {
  try {
    // Read inputs
    const apiKey = core.getInput('api-key', { required: true });
    const provider = core.getInput('provider') || 'anthropic';
    const model = core.getInput('model') || '';
    const passThreshold = parseInt(core.getInput('pass-threshold') || '80', 10);
    const rejectThreshold = parseInt(core.getInput('reject-threshold') || '39', 10);
    const postComment = core.getBooleanInput('post-comment');
    const githubToken = core.getInput('github-token', { required: true });
    const maxDiffSize = parseInt(core.getInput('max-diff-size') || '12000', 10);
    const ignorePaths = core.getInput('ignore-paths')
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);

    // Mask the API key in logs
    core.setSecret(apiKey);

    core.info(`PR Triage starting — provider: ${provider}, model: ${model || 'default'}`);

    // Initialize GitHub client
    const client = github.getOctokit(githubToken);

    // Gather PR context
    core.info('Gathering PR context...');
    const ctx = await gatherPRContext(client, ignorePaths);
    core.info(
      `PR #${ctx.pr.number}: "${ctx.pr.title}" by ${ctx.pr.author} — ` +
      `${ctx.files.length} files, ${ctx.linkedIssues.length} linked issue(s)`
    );

    // Skip drafts
    if (ctx.pr.isDraft) {
      core.info('Skipping draft PR.');
      core.setOutput('score', '0');
      core.setOutput('recommendation', 'SKIP');
      core.setOutput('summary', 'Draft PR — skipped evaluation.');
      return;
    }

    // Skip if no files changed
    if (ctx.files.length === 0) {
      core.info('No files changed (after filtering). Skipping.');
      core.setOutput('score', '0');
      core.setOutput('recommendation', 'SKIP');
      core.setOutput('summary', 'No relevant files changed.');
      return;
    }

    // Evaluate
    const settings: EvalSettings = {
      apiKey,
      provider,
      model,
      passThreshold,
      rejectThreshold,
      maxDiffSize,
    };

    core.info('Evaluating PR with LLM...');
    const result = await evaluatePR(ctx, settings);

    core.info(
      `Result: score=${result.score}, recommendation=${result.recommendation}`
    );

    // Set outputs
    core.setOutput('score', String(result.score));
    core.setOutput('recommendation', result.recommendation);
    core.setOutput('summary', result.summary);

    // Post comment
    if (postComment) {
      core.info('Posting triage comment...');
      await postOrUpdateComment(client, ctx.pr.number, result);
      core.info('Comment posted.');
    }

    core.info('PR Triage complete.');
  } catch (error) {
    if (error instanceof Error) {
      core.setFailed(`PR Triage failed: ${error.message}`);
    } else {
      core.setFailed('PR Triage failed with an unknown error');
    }
  }
}

run();
