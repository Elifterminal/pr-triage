import * as github from '@actions/github';
import { extractIssueNumbers, filterFilesByPath } from './utils';

type Octokit = ReturnType<typeof github.getOctokit>;

export interface PRData {
  number: number;
  title: string;
  body: string;
  author: string;
  baseBranch: string;
  headBranch: string;
  isDraft: boolean;
  labels: string[];
}

export interface PRFile {
  filename: string;
  status: string;
  patch: string;
  additions: number;
  deletions: number;
}

export interface LinkedIssue {
  number: number;
  title: string;
  body: string;
  labels: string[];
}

export interface RepoContext {
  description: string;
  language: string;
  contributing: string | null;
}

export interface PRContext {
  pr: PRData;
  files: PRFile[];
  diff: string;
  linkedIssues: LinkedIssue[];
  repo: RepoContext;
}

export function getPRData(): PRData {
  const pr = github.context.payload.pull_request;
  if (!pr) {
    throw new Error('This action must be triggered by a pull_request event');
  }

  return {
    number: pr.number,
    title: pr.title,
    body: pr.body || '',
    author: pr.user.login,
    baseBranch: pr.base.ref,
    headBranch: pr.head.ref,
    isDraft: pr.draft || false,
    labels: (pr.labels || []).map((l: { name: string }) => l.name),
  };
}

export async function getPRFiles(
  client: Octokit,
  prNumber: number,
  ignorePaths: string[]
): Promise<PRFile[]> {
  const { owner, repo } = github.context.repo;

  const files = await client.paginate(
    client.rest.pulls.listFiles,
    { owner, repo, pull_number: prNumber, per_page: 100 }
  );

  const filtered = filterFilesByPath(files, ignorePaths);

  return filtered.map((f) => ({
    filename: f.filename,
    status: f.status || 'modified',
    patch: f.patch || '',
    additions: f.additions || 0,
    deletions: f.deletions || 0,
  }));
}

export function buildDiffFromFiles(files: PRFile[]): string {
  return files
    .filter((f) => f.patch)
    .map((f) => `--- a/${f.filename}\n+++ b/${f.filename}\n${f.patch}`)
    .join('\n\n');
}

export async function getLinkedIssues(
  client: Octokit,
  prBody: string
): Promise<LinkedIssue[]> {
  const { owner, repo } = github.context.repo;
  const issueNumbers = extractIssueNumbers(prBody);

  const issues: LinkedIssue[] = [];
  for (const num of issueNumbers.slice(0, 3)) {
    try {
      const { data } = await client.rest.issues.get({
        owner,
        repo,
        issue_number: num,
      });
      issues.push({
        number: data.number,
        title: data.title,
        body: data.body || '',
        labels: (data.labels || []).map((l) =>
          typeof l === 'string' ? l : l.name || ''
        ),
      });
    } catch {
      // Issue might not exist or be in a different repo
    }
  }
  return issues;
}

export async function getRepoContext(client: Octokit): Promise<RepoContext> {
  const { owner, repo } = github.context.repo;

  let description = '';
  let language = '';
  let contributing: string | null = null;

  try {
    const { data } = await client.rest.repos.get({ owner, repo });
    description = data.description || '';
    language = data.language || '';
  } catch {
    // Fallback
  }

  try {
    const { data } = await client.rest.repos.getContent({
      owner,
      repo,
      path: 'CONTRIBUTING.md',
    });
    if ('content' in data && data.content) {
      const decoded = Buffer.from(data.content, 'base64').toString('utf-8');
      contributing = decoded.substring(0, 1500);
    }
  } catch {
    // No CONTRIBUTING.md
  }

  return { description, language, contributing };
}

export async function gatherPRContext(
  client: Octokit,
  ignorePaths: string[]
): Promise<PRContext> {
  const pr = getPRData();
  const [files, linkedIssues, repo] = await Promise.all([
    getPRFiles(client, pr.number, ignorePaths),
    getLinkedIssues(client, pr.body),
    getRepoContext(client),
  ]);
  const diff = buildDiffFromFiles(files);

  return { pr, files, diff, linkedIssues, repo };
}
