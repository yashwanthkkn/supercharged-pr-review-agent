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
  const response = await callLLM({ system: SYSTEM_PROMPT, messages: [{ role: 'user', content: prompt }] });
  const raw = response.content.find(b => b.type === 'text')?.text ?? '';

  const jsonText = raw.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '').trim();
  try {
    return JSON.parse(jsonText);
  } catch {
    console.error('Could not parse Claude response as JSON. Raw:\n' + raw);
    process.exit(1);
  }
}
