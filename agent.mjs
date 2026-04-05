import 'dotenv/config';
import {
  BedrockRuntimeClient,
  InvokeModelWithResponseStreamCommand,
} from '@aws-sdk/client-bedrock-runtime';
import fetch from 'node-fetch';

const MODEL_ID = 'us.anthropic.claude-haiku-4-5-20251001-v1:0';

// ─── 1. Parse the GitHub PR URL ────────────────────────────────────────────

function parsePrUrl(url) {
  const match = url.match(/github\.com\/([^/]+)\/([^/]+)\/pull\/(\d+)/);
  if (!match) throw new Error('Invalid GitHub PR URL');
  return { owner: match[1], repo: match[2], prNumber: match[3] };
}

// ─── 2. Fetch PR data from GitHub API ─────────────────────────────────────

async function fetchPrData(owner, repo, prNumber) {
  const apiUrl = `https://api.github.com/repos/${owner}/${repo}/pulls/${prNumber}`;
  const headers = { 'User-Agent': 'pr-review-agent' };
  if (process.env.GITHUB_TOKEN) {
    headers['Authorization'] = `Bearer ${process.env.GITHUB_TOKEN}`;
  }

  const [metaRes, diffRes] = await Promise.all([
    fetch(apiUrl, { headers }),
    fetch(apiUrl, { headers: { ...headers, Accept: 'application/vnd.github.v3.diff' } }),
  ]);

  if (!metaRes.ok) throw new Error(`GitHub API error: ${metaRes.status} ${metaRes.statusText}`);

  const meta = await metaRes.json();
  let diff = await diffRes.text();

  if (diff.length > 50_000) {
    diff = diff.slice(0, 50_000) + '\n\n[Diff truncated to fit context window]';
  }

  return { title: meta.title, body: meta.body || '(no description)', diff };
}

// ─── 3. Send to Claude via Bedrock and stream the response ─────────────────

async function reviewWithClaude({ title, body, diff }) {
  const client = new BedrockRuntimeClient({ region: process.env.AWS_REGION || 'us-east-1' });

  const response = await client.send(
    new InvokeModelWithResponseStreamCommand({
      modelId: MODEL_ID,
      contentType: 'application/json',
      accept: 'application/json',
      body: JSON.stringify({
        anthropic_version: 'bedrock-2023-05-31',
        max_tokens: 1024,
        system: 'You are an expert code reviewer. Provide clear, actionable feedback. Be specific, reference line changes, and prioritize issues by severity.',
        messages: [{
          role: 'user',
          content: `Please review this pull request:

Title: ${title}
Description: ${body}

Diff:
${diff}

Provide a structured review with these sections:

🔴 CRITICAL - bugs, security issues, data loss risks (must fix)
🟡 WARNING - missing error handling, edge cases, bad practices (should fix)
🔵 SUGGESTION - readability, naming, minor improvements (nice to have)
✅ LOOKS GOOD - things done well (always include at least one)

For each issue, mention the specific file and what the fix should be.
Keep the tone direct but constructive — like a senior dev who wants the PR to succeed.`,
        }],
      }),
    })
  );

  const decoder = new TextDecoder();
  for await (const event of response.body) {
    if (!event.chunk?.bytes) continue;
    const chunk = JSON.parse(decoder.decode(event.chunk.bytes));
    if (chunk.type === 'content_block_delta' && chunk.delta?.text) {
      process.stdout.write(chunk.delta.text);
    }
  }
  process.stdout.write('\n');
}

// ─── Main ──────────────────────────────────────────────────────────────────

const url = process.argv[2];
if (!url) {
  console.error('Usage: node agent.mjs <github-pr-url>');
  process.exit(1);
}

const { owner, repo, prNumber } = parsePrUrl(url);
const prData = await fetchPrData(owner, repo, prNumber);

console.log('─'.repeat(50));
console.log(`Reviewing PR #${prNumber}: ${prData.title}`);
console.log('─'.repeat(50) + '\n');

await reviewWithClaude(prData);
