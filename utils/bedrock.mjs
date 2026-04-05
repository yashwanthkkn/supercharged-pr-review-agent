import {
  BedrockRuntimeClient,
  InvokeModelCommand,
} from '@aws-sdk/client-bedrock-runtime';

const MODEL_ID = 'us.anthropic.claude-haiku-4-5-20251001-v1:0';

// Generic LLM call — supports tools for the agentic loop.
// Returns the full Anthropic response: { content, stop_reason, ... }
export async function callLLM({ system, messages, tools = [] }) {
  const client = new BedrockRuntimeClient({ region: process.env.AWS_REGION || 'us-east-1' });

  const bodyObj = {
    anthropic_version: 'bedrock-2023-05-31',
    max_tokens: 10000,
    system,
    messages,
  };
  if (tools.length) {
    bodyObj.tools = tools;
    bodyObj.tool_choice = { type: 'auto' };
  }

  const response = await client.send(
    new InvokeModelCommand({
      modelId: MODEL_ID,
      contentType: 'application/json',
      accept: 'application/json',
      body: JSON.stringify(bodyObj),
    })
  );

  const result = JSON.parse(new TextDecoder().decode(response.body));
  const { input_tokens, output_tokens } = result.usage ?? {};
  console.log(`token : in=${input_tokens}  out=${output_tokens}`);
  return result;
}
