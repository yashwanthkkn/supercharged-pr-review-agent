import 'dotenv/config';
import { callLLM }               from './utils/bedrock.mjs';
import { TOOLS, executeTool }    from './utils/tools.mjs';
import { buildHtml, saveReport } from './utils/report.mjs';

const SYSTEM_PROMPT = `You are a PR review agent with three tools: fetch_pr_data, review_pr, and post_github_comment.

When to use what tool
1. fetch_pr_data — if you need to get the PR diff and metadata
2. review_pr — if you need analyse the diff and get structured comments
3. post_github_comment — if you need to post comments to the PR. Only post CRITICAL, WARNING, and SUGGESTION (pass owner, repo, prNumber from tool 1 and the filtered comments from tool 2)`;

// ─── Get PR URL from CLI ───────────────────────────────────────────────────

const url = process.argv[2];
if (!url) {
  console.error('Usage: node agent.mjs <github-pr-url>');
  process.exit(1);
}

console.log(`\nStarting PR review agent for: ${url}\n`);

// ─── Agentic loop ──────────────────────────────────────────────────────────

const messages = [{ role: 'user', content: `Please review this PR: ${url}` }];
const toolOutputs = {};

while (true) {
  const response = await callLLM({ system: SYSTEM_PROMPT, messages, tools: TOOLS });
  messages.push({ role: 'assistant', content: response.content });

  if (response.stop_reason !== 'tool_use') break;

  // Execute tool calls and feed results back into conversation
  const toolResults = [];
  for (const block of response.content) {
    if (block.type !== 'tool_use') continue;

    console.log(`  ⚙  ${block.name}...`);
    const result = await executeTool(block.name, block.input);
    toolOutputs[block.name] = result;

    toolResults.push({
      type: 'tool_result',
      tool_use_id: block.id,
      content: JSON.stringify(result),
    });
  }

  messages.push({ role: 'user', content: toolResults });
}

// ─── Build and save the HTML report ───────────────────────────────────────

const prData = toolOutputs['fetch_pr_data'];

const comments = toolOutputs['review_pr'];

const html = buildHtml({ ...prData, comments });
const filename = await saveReport(prData.prNumber, prData.title, html);

// ─── Print summary ─────────────────────────────────────────────────────────

const counts = { CRITICAL: 0, WARNING: 0, SUGGESTION: 0, LOOKS_GOOD: 0 };
for (const c of comments) counts[c.severity] = (counts[c.severity] ?? 0) + 1;

console.log('\n' + '─'.repeat(50));
console.log(`  🔴 Critical:   ${counts.CRITICAL}`);
console.log(`  🟡 Warning:    ${counts.WARNING}`);
console.log(`  🔵 Suggestion: ${counts.SUGGESTION}`);
console.log(`  ✅ Looks good: ${counts.LOOKS_GOOD}`);
console.log('─'.repeat(50));
console.log(`\n  Report saved → reviews/${filename}\n`);
