# PR Review Agent

A CLI tool that reviews GitHub pull requests using Claude AI via AWS Bedrock. Pass a PR URL, get a structured code review streamed to your terminal in real time.

## Prerequisites

- Node.js 18+
- AWS account with Bedrock access enabled
- Claude Sonnet model enabled in your AWS Bedrock console

## Setup

### 1. Install dependencies

```bash
cd pr-review-agent
npm install
```

### 2. Enable Claude in AWS Bedrock

1. Open the [AWS Bedrock Console](https://console.aws.amazon.com/bedrock/home)
2. In the left sidebar, click **Model access**
3. Click **Modify model access**
4. Find **Claude** under Anthropic and enable **Claude Sonnet** (`anthropic.claude-sonnet-4-5`)
5. Submit the request — access is usually granted instantly

### 3. Configure environment

```bash
cp .env.example .env
```

Edit `.env` with your values:

```
AWS_ACCESS_KEY_ID=your_key_here
AWS_SECRET_ACCESS_KEY=your_secret_here
AWS_REGION=us-east-1
GITHUB_TOKEN=optional_for_private_repos
```

Your AWS IAM user/role needs the `bedrock:InvokeModelWithResponseStream` permission.

### 4. Run

```bash
node agent.mjs <github-pr-url>
```

## Example

```bash
node agent.mjs https://github.com/expressjs/express/pull/3860
```

Output:

```
──────────────────────────────────────────────────
Reviewing PR #3860: Fix res.sendFile root option bug
──────────────────────────────────────────────────

🔴 CRITICAL
...
🟡 WARNING
...
🔵 SUGGESTION
...
✅ LOOKS GOOD
...
```

## Private repos

Add a GitHub personal access token to `.env`:

```
GITHUB_TOKEN=ghp_your_token_here
```

Generate one at: GitHub → Settings → Developer settings → Personal access tokens → Tokens (classic) with `repo` scope.

## Troubleshooting

### `AWS credentials not found`
Make sure `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` are set in your `.env` file and the file is in the same directory as `agent.mjs`.

### `Model not enabled in Bedrock`
The Claude Sonnet model needs to be explicitly enabled. Follow step 2 above. Note that model availability varies by region — if `us-east-1` doesn't work, try `us-west-2`.

### `GitHub rate limit hit`
The GitHub API allows 60 unauthenticated requests/hour. Add a `GITHUB_TOKEN` to `.env` to raise this to 5,000/hour.

### `PR not found`
For private repos, a `GITHUB_TOKEN` with `repo` scope is required.

### Region issues
Some Claude models are only available in specific AWS regions. If you get an access error even after enabling the model, try setting `AWS_REGION=us-west-2` in your `.env`.
