import { callLLM } from './bedrock.mjs';

const SYSTEM_PROMPT = `You are an expert code reviewer. Review the pull request diff and return ONLY a JSON array — no prose, no markdown fences.

Each element must have exactly these fields:
  { "file": "<filename from diff>", "severity": "<CRITICAL|WARNING|SUGGESTION|LOOKS_GOOD>", "line": <line number or null>, "comment": "<actionable feedback>" }

Rules:
- CRITICAL = bugs, security issues, data loss
- WARNING = missing error handling, bad practices
- SUGGESTION = readability, naming improvements
- LOOKS_GOOD = things done well (include at least one)
- Return ONLY the JSON array, starting with [ and ending with ]`;

// Builds the prompt, calls the LLM, parses and returns the comments array.
export async function reviewPr({ title, body, diff }) {
  const prompt = `PR Title: ${title}\nDescription: ${body}\n\nDiff:\n${diff}`;

  const frames = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
  let i = 0;
  const spinner = setInterval(() => process.stderr.write(`\r${frames[i++ % frames.length]} Analyzing with Claude...`), 80);

  const raw = await callLLM({ system: SYSTEM_PROMPT, prompt });

  clearInterval(spinner);
  process.stderr.write('\r' + ' '.repeat(40) + '\r');

  const jsonText = raw.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '').trim();
  try {
    return JSON.parse(jsonText);
  } catch {
    console.error('Could not parse Claude response as JSON. Raw:\n' + raw);
    process.exit(1);
  }
}
