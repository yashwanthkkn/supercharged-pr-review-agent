import {
  BedrockRuntimeClient,
  InvokeModelWithResponseStreamCommand,
} from '@aws-sdk/client-bedrock-runtime';
import fetch from 'node-fetch';

// ─── Config ────────────────────────────────────────────────────────────────

const MODEL_ID = 'us.anthropic.claude-3-7-sonnet-20250219-v1:0';
const MAX_DIFF_CHARS = 50_000;
const MAX_TOKENS = 1024;

// ─── URL Parser ────────────────────────────────────────────────────────────

function parsePrUrl(url) {
  const match = url.match(
    /^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/pull\/(\d+)/
  );
  if (!match) {
    console.error(
      'Error: Invalid GitHub PR URL.\n' +
      'Expected format: https://github.com/owner/repo/pull/123'
    );
    process.exit(1);
  }
  return { owner: match[1], repo: match[2], prNumber: match[3] };
}

// ─── GitHub API ────────────────────────────────────────────────────────────

async function fetchPrData(owner, repo, prNumber) {
  const baseUrl = `https://api.github.com/repos/${owner}/${repo}/pulls/${prNumber}`;
  const headers = { 'User-Agent': 'pr-review-agent' };
  if (process.env.GITHUB_TOKEN) {
    headers['Authorization'] = `Bearer ${process.env.GITHUB_TOKEN}`;
  }

  // Fetch metadata
  const metaRes = await fetch(baseUrl, { headers });

  if (metaRes.status === 404) {
    console.error(
      'Error: PR not found. Is this a private repo? Add GITHUB_TOKEN to .env'
    );
    process.exit(1);
  }
  if (metaRes.status === 403 || metaRes.status === 429) {
    console.error(
      'Error: GitHub rate limit hit. Add GITHUB_TOKEN to .env for higher limits'
    );
    process.exit(1);
  }
  if (!metaRes.ok) {
    console.error(`Error: GitHub API returned ${metaRes.status}: ${metaRes.statusText}`);
    process.exit(1);
  }

  const meta = await metaRes.json();

  // Fetch diff
  const diffRes = await fetch(baseUrl, {
    headers: { ...headers, Accept: 'application/vnd.github.v3.diff' },
  });

  if (!diffRes.ok) {
    console.error(`Error: Could not fetch PR diff (${diffRes.status})`);
    process.exit(1);
  }

  let diff = await diffRes.text();
  let diffNote = '';
  if (diff.length > MAX_DIFF_CHARS) {
    diff = diff.slice(0, MAX_DIFF_CHARS);
    diffNote = '\n\n[Note: Diff truncated to fit context window]';
  }

  return {
    title: meta.title,
    body: meta.body || '(no description)',
    diff: diff + diffNote,
    prNumber,
  };
}

// ─── Bedrock Streaming ─────────────────────────────────────────────────────

async function reviewWithClaude(prData) {
  const region = process.env.AWS_REGION || 'us-east-1';

  let client;
  try {
    client = new BedrockRuntimeClient({ region });
  } catch (err) {
    console.error('Error: Failed to initialize Bedrock client.\n' + err.message);
    process.exit(1);
  }

  const systemPrompt =
    'You are an expert code reviewer. Your job is to review pull request diffs and\n' +
    'provide clear, actionable feedback. Be specific, reference line changes, and\n' +
    'prioritize issues by severity.';

  const userPrompt =
    `Please review this pull request:\n\n` +
    `Title: ${prData.title}\n` +
    `Description: ${prData.body}\n\n` +
    `Diff:\n${prData.diff}\n\n` +
    `Provide a structured review with these sections:\n\n` +
    `🔴 CRITICAL - bugs, security issues, data loss risks (must fix)\n` +
    `🟡 WARNING - missing error handling, edge cases, bad practices (should fix)\n` +
    `🔵 SUGGESTION - readability, naming, minor improvements (nice to have)\n` +
    `✅ LOOKS GOOD - things done well (always include at least one)\n\n` +
    `For each issue, mention the specific file and what the fix should be.\n` +
    `Keep the tone direct but constructive — like a senior dev who wants\n` +
    `the PR to succeed.`;

  const body = JSON.stringify({
    anthropic_version: 'bedrock-2023-05-31',
    max_tokens: MAX_TOKENS,
    system: systemPrompt,
    messages: [{ role: 'user', content: userPrompt }],
  });

  const command = new InvokeModelWithResponseStreamCommand({
    modelId: MODEL_ID,
    contentType: 'application/json',
    accept: 'application/json',
    body,
  });

  let response;
  try {
    response = await client.send(command);
  } catch (err) {
    const msg = err.message || '';
    if (
      msg.includes('credentials') ||
      msg.includes('Could not load credentials') ||
      msg.includes('ExpiredToken') ||
      err.name === 'CredentialsProviderError'
    ) {
      console.error(
        'Error: AWS credentials not found. Check AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY in your .env'
      );
    } else if (
      msg.includes('AccessDeniedException') ||
      msg.includes('not authorized') ||
      msg.includes('is not enabled') ||
      err.name === 'AccessDeniedException'
    ) {
      console.error(
        'Error: Model not enabled in Bedrock. Go to AWS Console → Bedrock → Model Access and enable Claude Sonnet'
      );
    } else {
      console.error('Error calling Bedrock: ' + msg);
    }
    process.exit(1);
  }

  const decoder = new TextDecoder();

  for await (const event of response.body) {
    if (!event.chunk?.bytes) continue;
    const text = decoder.decode(event.chunk.bytes);
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      continue;
    }
    if (parsed.type === 'content_block_delta' && parsed.delta?.text) {
      process.stdout.write(parsed.delta.text);
    }
  }

  // Ensure output ends with a newline
  process.stdout.write('\n');
}

// ─── Main ──────────────────────────────────────────────────────────────────

async function main() {
  const url = process.argv[2];
  if (!url) {
    console.error(
      'Usage: node agent.mjs <github-pr-url>\n' +
      'Example: node agent.mjs https://github.com/expressjs/express/pull/3860'
    );
    process.exit(1);
  }

  const { owner, repo, prNumber } = parsePrUrl(url);
  const prData = await fetchPrData(owner, repo, prNumber);

  const divider = '─'.repeat(50);
  console.log(divider);
  console.log(`Reviewing PR #${prData.prNumber}: ${prData.title}`);
  console.log(divider);
  console.log();

  await reviewWithClaude(prData);
}

main().catch((err) => {
  console.error('Unexpected error:', err.message);
  process.exit(1);
});
