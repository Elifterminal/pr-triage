export function extractIssueNumbers(body: string | null): number[] {
  if (!body) return [];
  const pattern = /(?:fix(?:es|ed)?|close[sd]?|resolve[sd]?)\s+#(\d+)/gi;
  const matches: number[] = [];
  let match;
  while ((match = pattern.exec(body)) !== null) {
    matches.push(parseInt(match[1], 10));
  }
  return [...new Set(matches)];
}

export function truncateDiff(diff: string, maxChars: number): string {
  if (diff.length <= maxChars) return diff;

  const files = diff.split(/^diff --git /m).filter(Boolean);
  let result = '';
  let remaining = maxChars;
  let includedCount = 0;

  for (const file of files) {
    const fileChunk = `diff --git ${file}`;
    if (remaining <= 0) break;

    if (fileChunk.length <= remaining) {
      result += fileChunk;
      remaining -= fileChunk.length;
      includedCount++;
    } else {
      result += fileChunk.substring(0, remaining);
      result += '\n... [truncated]';
      remaining = 0;
      includedCount++;
    }
  }

  const omitted = files.length - includedCount;
  if (omitted > 0) {
    result += `\n\n... and ${omitted} more file(s) changed (diff truncated for size)`;
  }

  return result;
}

export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

export function filterFilesByPath<T extends { filename: string }>(
  files: T[],
  ignorePaths: string[]
): T[] {
  if (ignorePaths.length === 0) return files;

  return files.filter((file) => {
    return !ignorePaths.some((pattern) => {
      const regex = globToRegex(pattern);
      return regex.test(file.filename);
    });
  });
}

function globToRegex(glob: string): RegExp {
  const escaped = glob
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '{{GLOBSTAR}}')
    .replace(/\*/g, '[^/]*')
    .replace(/\?/g, '[^/]')
    .replace(/\{\{GLOBSTAR\}\}/g, '.*');
  return new RegExp(`^${escaped}$`);
}
