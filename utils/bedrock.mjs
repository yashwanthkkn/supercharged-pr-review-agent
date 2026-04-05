import {
  BedrockRuntimeClient,
  InvokeModelWithResponseStreamCommand,
} from '@aws-sdk/client-bedrock-runtime';

const MODEL_ID = 'us.anthropic.claude-haiku-4-5-20251001-v1:0';

// Sends { system, prompt } to Bedrock and returns the full response text.
export async function callLLM({ system, prompt }) {
  const client = new BedrockRuntimeClient({ region: process.env.AWS_REGION || 'us-east-1' });

  const response = await client.send(
    new InvokeModelWithResponseStreamCommand({
      modelId: MODEL_ID,
      contentType: 'application/json',
      accept: 'application/json',
      body: JSON.stringify({
        anthropic_version: 'bedrock-2023-05-31',
        max_tokens: 4096,
        system,
        messages: [{ role: 'user', content: prompt }],
      }),
    })
  );

  const decoder = new TextDecoder();
  let text = '';
  for await (const event of response.body) {
    if (!event.chunk?.bytes) continue;
    const chunk = JSON.parse(decoder.decode(event.chunk.bytes));
    if (chunk.type === 'content_block_delta' && chunk.delta?.text) {
      text += chunk.delta.text;
    }
  }
  return text;
}
