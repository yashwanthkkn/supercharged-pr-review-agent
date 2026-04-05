import 'dotenv/config';
import { parsePrUrl, fetchPrData } from './utils/github.mjs';
import { reviewPr }                from './utils/review.mjs';
import { buildHtml, saveReport }   from './utils/report.mjs';

// ─── Get PR URL from CLI ───────────────────────────────────────────────────

const url = process.argv[2];
if (!url) {
  console.error('Usage: node agent.mjs <github-pr-url>');
  process.exit(1);
}

// ─── Step 1: Parse the URL ─────────────────────────────────────────────────

const { owner, repo, prNumber } = parsePrUrl(url);

// ─── Step 2: Fetch PR data from GitHub ────────────────────────────────────

const prData = await fetchPrData(owner, repo, prNumber);
console.log(`\nReviewing PR #${prNumber}: ${prData.title}`);

// ─── Step 3: Get Claude's review via AWS Bedrock ──────────────────────────

const comments = await reviewPr(prData);

// ─── Step 4: Build HTML report and save to /reviews ───────────────────────

const html = buildHtml({ ...prData, comments });
const filename = await saveReport(prNumber, prData.title, html);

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
