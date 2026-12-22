# ops-demo

A small MCP server in TypeScript (stdio). It gives an AI agent two tools:

| Tool | What it does |
|---|---|
| `github_list_issues` | Lists open issues of a public GitHub repository (REST API) |
| `slack_post_message` | Posts a short message to Slack (incoming webhook) |

## Run it

Requires Node.js 22 or newer.

    npm install
    npm run build

Open Claude Code in this folder and approve the `ops-demo` server (see `.mcp.json`).
Then ask: "List 3 open issues from nodejs/node".

For Slack, set the `SLACK_WEBHOOK_URL` environment variable before you start Claude Code.
Never commit it.

## Security

- Secrets come from environment variables only.
- Inputs are validated and requests time out after 10 seconds.
- Issue titles are untrusted text. Review any message before the agent sends it to Slack.

## Status

This is a learning project. It started from an AI-generated skeleton.
Tested from Claude Code: listing GitHub issues (`github_list_issues`) and Slack delivery (`slack_post_message`).
Not tested yet: the Docker image.
