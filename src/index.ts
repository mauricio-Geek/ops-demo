import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { z } from "zod";

function createServer() {
  const server = new McpServer({ name: "ops-demo", version: "1.0.0" });

  server.registerTool(
    "github_list_issues",
    {
      description:
        "List open issues of a public GitHub repository. Returns number, title and URL.",
      inputSchema: z.object({
        owner: z.string().regex(/^[\w.-]+$/).describe("Repository owner, e.g. nodejs"),
        repo: z.string().regex(/^[\w.-]+$/).describe("Repository name, e.g. node"),
        limit: z.number().int().min(1).max(20).default(5).describe("Max results"),
      }),
    },
    async ({ owner, repo, limit }) => {
      const fail = (text: string) => ({
        content: [{ type: "text" as const, text }],
        isError: true,
      });
      const headers: Record<string, string> = {
        Accept: "application/vnd.github+json",
        "User-Agent": "mcp-demo",
      };
      // Optional token: read from the environment, never from code.
      if (process.env.GITHUB_TOKEN) {
        headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
      }
      try {
        const res = await fetch(
          `https://api.github.com/repos/${owner}/${repo}/issues?state=open&per_page=50`,
          { headers, signal: AbortSignal.timeout(10_000) },
        );
        if (!res.ok) {
          return fail(`GitHub returned HTTP ${res.status}. Check owner/repo, or set GITHUB_TOKEN if rate limited.`);
        }
        const data = (await res.json()) as Array<{
          number: number;
          title: string;
          html_url: string;
          pull_request?: unknown;
        }>;
        const issues = data
          .filter((i) => !i.pull_request) // this endpoint also returns PRs
          .slice(0, limit)
          .map((i) => ({ number: i.number, title: i.title, url: i.html_url }));
        return { content: [{ type: "text" as const, text: JSON.stringify(issues) }] };
      } catch (error) {
        console.error(error); // stderr only: stdout carries the protocol
        return fail("Could not reach GitHub (network error or timeout). Try again.");
      }
    },
  );

  server.registerTool(
    "slack_post_message",
    {
      description:
        "Post a short message to the team's Slack channel. Only use when the user asks to send it.",
      inputSchema: z.object({ text: z.string().min(1).max(1000) }),
    },
    async ({ text }) => {
      const url = process.env.SLACK_WEBHOOK_URL; // secret: env only
      if (!url) {
        return { content: [{ type: "text" as const, text: "SLACK_WEBHOOK_URL is not set." }], isError: true };
      }
      // Never include the value in the message: the webhook URL is a secret.
      if (!url.startsWith("https://hooks.slack.com/")) {
        return {
          content: [{ type: "text" as const, text: "SLACK_WEBHOOK_URL is not valid. It must start with https://hooks.slack.com/" }],
          isError: true,
        };
      }
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text }),
          signal: AbortSignal.timeout(10_000),
        });
        return {
          content: [{ type: "text" as const, text: res.ok ? "Message sent." : `Slack returned HTTP ${res.status}.` }],
          isError: !res.ok,
        };
      } catch (error) {
        console.error(error);
        return { content: [{ type: "text" as const, text: "Could not reach Slack." }], isError: true };
      }
    },
  );

  return server;
}

serveStdio(createServer, {
  onerror: (error) => console.error("MCP server error:", error),
});
console.error("ops-demo MCP server running on stdio");
