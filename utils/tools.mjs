import { parsePrUrl, fetchPrData } from './github.mjs';
import { reviewPr } from './review.mjs';

// ─── Tool definitions (sent to Claude so it knows what it can call) ─────────

export const TOOLS = [
  {
    name: 'fetch_pr_data',
    description: 'Fetches PR metadata and diff from GitHub given a PR URL.',
    input_schema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'Full GitHub PR URL' },
      },
      required: ['url'],
    },
  },
  {
    name: 'review_pr',
    description: 'Reviews a PR diff and returns a structured list of code review comments.',
    input_schema: {
      type: 'object',
      properties: {
        title:  { type: 'string' },
        body:   { type: 'string' },
        diff:   { type: 'string' },
        prNumber: { type: 'string' },
      },
      required: ['title', 'diff', 'prNumber'],
    },
  },
];

// ─── Tool executor — routes tool_use blocks to the real implementations ─────

export async function executeTool(name, input) {
  if (name === 'fetch_pr_data') {
    const { owner, repo, prNumber } = parsePrUrl(input.url);
    return await fetchPrData(owner, repo, prNumber);
  }

  if (name === 'review_pr') {
    return await reviewPr(input);
  }

  throw new Error(`Unknown tool: ${name}`);
}
