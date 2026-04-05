import fetch from 'node-fetch';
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
        title:    { type: 'string' },
        body:     { type: 'string' },
        diff:     { type: 'string' },
        prNumber: { type: 'string' },
      },
      required: ['title', 'diff', 'prNumber'],
    },
  },
  {
    name: 'post_github_comment',
    description: 'Posts the code review as a markdown comment on the GitHub PR. Only include CRITICAL, WARNING, and SUGGESTION items — omit LOOKS_GOOD.',
    input_schema: {
      type: 'object',
      properties: {
        owner:    { type: 'string' },
        repo:     { type: 'string' },
        prNumber: { type: 'string' },
        comments: {
          type: 'array',
          description: 'Review comments — only CRITICAL, WARNING, SUGGESTION severities',
          items: {
            type: 'object',
            properties: {
              severity: { type: 'string', enum: ['CRITICAL', 'WARNING', 'SUGGESTION'] },
              file:     { type: 'string' },
              line:     { type: ['number', 'null'] },
              comment:  { type: 'string' },
            },
            required: ['severity', 'file', 'comment'],
          },
        },
      },
      required: ['owner', 'repo', 'prNumber', 'comments'],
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

  if (name === 'post_github_comment') {
    return await postGithubComment(input);
  }

  throw new Error(`Unknown tool: ${name}`);
}

// ─── post_github_comment implementation ───────────────────────────────────

const SEVERITY_EMOJI = { CRITICAL: '🔴', WARNING: '🟡', SUGGESTION: '🔵' };

async function postGithubComment({ owner, repo, prNumber, comments }) {
  const lines = ['## Code Review\n'];

  for (const sev of ['CRITICAL', 'WARNING', 'SUGGESTION']) {
    const group = comments.filter(c => c.severity === sev);
    if (!group.length) continue;

    lines.push(`### ${SEVERITY_EMOJI[sev]} ${sev}\n`);
    for (const c of group) {
      const loc = c.line ? `\`${c.file}:${c.line}\`` : `\`${c.file}\``;
      lines.push(`- **${loc}** — ${c.comment}`);
    }
    lines.push('');
  }

  lines.push('---');
  lines.push('*Posted by PR Review Agent*');

  const res = await fetch(
    `https://api.github.com/repos/${owner}/${repo}/issues/${prNumber}/comments`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
        'Content-Type': 'application/json',
        'User-Agent': 'pr-review-agent',
      },
      body: JSON.stringify({ body: lines.join('\n') }),
    }
  );

  if (!res.ok) throw new Error(`GitHub comment failed: ${res.status} ${res.statusText}`);
  const data = await res.json();
  return { url: data.html_url };
}
