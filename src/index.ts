import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { z } from "zod";

// Splits CSV text into rows. Commas, line breaks and "" inside quotes are data.
function parseCsv(csv: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const endRow = () => {
    row.push(field);
    rows.push(row);
    row = [];
    field = "";
  };
  for (let i = 0; i < csv.length; i++) {
    const c = csv[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (csv[i + 1] === '"') {
        field += '"'; // "" means one quote character
        i++;
      } else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n") endRow();
    else if (c !== "\r") field += c;
  }
  if (field || row.length) endRow(); // last line without a line break
  return rows;
}

const MAX_COUNTS = 50; // keeps the answer short for columns with many values

const MAX_EXAMPLES = 10; // examples per problem in sheet_audit

// rowNumbers[i] is the row of data[i] as shown in Google Sheets (first row = 1).
type Sheet = { columns: string[]; data: string[][]; rowNumbers: number[] };

// Same text if only upper/lower case or extra spaces are different.
const normalize = (text: string) => text.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();

// Downloads the whole sheet. Returns the column names and rows, or a clear error.
async function loadSheet(): Promise<Sheet | { error: string }> {
  const id = process.env.SHEET_ID;
  if (!id) return { error: "SHEET_ID is not set." };
  if (!/^[\w-]+$/.test(id)) {
    return { error: "SHEET_ID is not valid. Use only the ID from the sheet URL, not the full URL." };
  }
  try {
    const res = await fetch(
      `https://docs.google.com/spreadsheets/d/${id}/export?format=csv`,
      { signal: AbortSignal.timeout(10_000) },
    );
    // For a private sheet, Google can send a sign-in page (HTML) with status 200.
    const isCsv = res.headers.get("content-type")?.includes("text/csv") ?? false;
    if ([401, 403, 404].includes(res.status) || (res.ok && !isCsv)) {
      return { error: 'Cannot read the sheet. Check SHEET_ID and share the sheet as "Anyone with the link: Viewer".' };
    }
    if (!res.ok) return { error: `Google Sheets returned HTTP ${res.status}. Try again later.` };

    // Number the rows before skipping the empty ones, so the numbers match the sheet.
    const [first, ...rest] = parseCsv(await res.text())
      .map((values, i) => ({ values, rowNumber: i + 1 }))
      .filter(({ values }) => values.some((value) => value !== ""));
    const header = first?.values ?? [];
    // Empty or repeated names would lose data in an object, so use column_N.
    const columns = header.map((name, i) =>
      name && header.indexOf(name) === i ? name : `column_${i + 1}`,
    );
    return { columns, data: rest.map((r) => r.values), rowNumbers: rest.map((r) => r.rowNumber) };
  } catch (error) {
    console.error(error);
    return { error: "Could not reach Google Sheets (network error or timeout). Try again." };
  }
}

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

  server.registerTool(
    "sheet_read_rows",
    {
      description:
        "Read rows of the configured Google Sheet. Returns JSON objects that use the first row as column names. Use offset to read the next rows.",
      inputSchema: z.object({
        limit: z.number().int().min(1).max(20).default(5).describe("Max rows"),
        offset: z.number().int().min(0).default(0).describe("Data rows to skip, not counting the column names"),
      }),
    },
    async ({ limit, offset }) => {
      const sheet = await loadSheet();
      if ("error" in sheet) {
        return { content: [{ type: "text" as const, text: sheet.error }], isError: true };
      }
      const rows = sheet.data
        .slice(offset, offset + limit)
        .map((r) => Object.fromEntries(sheet.columns.map((name, i) => [name, r[i] ?? ""])));
      return { content: [{ type: "text" as const, text: JSON.stringify(rows) }] };
    },
  );

  server.registerTool(
    "sheet_count_by",
    {
      description:
        "Count the rows of the configured Google Sheet for each value of one column. Uses all rows, not a sample. Returns JSON, most frequent first.",
      inputSchema: z.object({
        column: z.string().min(1).max(200).describe("Exact column name, e.g. Status"),
      }),
    },
    async ({ column }) => {
      const sheet = await loadSheet();
      if ("error" in sheet) {
        return { content: [{ type: "text" as const, text: sheet.error }], isError: true };
      }
      const index = sheet.columns.indexOf(column);
      if (index === -1) {
        const text = `Column "${column}" not found. Available columns: ${sheet.columns.join(", ")}`;
        return { content: [{ type: "text" as const, text }], isError: true };
      }
      const totals = new Map<string, number>();
      for (const row of sheet.data) {
        const value = row[index] ?? "";
        totals.set(value, (totals.get(value) ?? 0) + 1);
      }
      const counts = [...totals]
        .map(([value, count]) => ({ value, count }))
        .sort((a, b) => b.count - a.count);
      const result = {
        column,
        totalRows: sheet.data.length,
        distinctValues: counts.length,
        valuesNotShown: Math.max(0, counts.length - MAX_COUNTS),
        counts: counts.slice(0, MAX_COUNTS),
      };
      return { content: [{ type: "text" as const, text: JSON.stringify(result) }] };
    },
  );

  server.registerTool(
    "sheet_audit",
    {
      description:
        "Audit product names in the configured Google Sheet: repeated Spanish names, possibly untranslated names, and names with \"(copia)\". Read only. Uses all rows. Returns JSON with totals and up to 10 examples per problem, with sheet row numbers.",
      inputSchema: z.object({
        spanish_column: z.string().min(1).max(200).describe("Exact name of the column with the Spanish name"),
        english_column: z.string().min(1).max(200).describe("Exact name of the column with the English name"),
      }),
    },
    async ({ spanish_column, english_column }) => {
      const fail = (text: string) => ({
        content: [{ type: "text" as const, text }],
        isError: true,
      });
      if (spanish_column === english_column) return fail("spanish_column and english_column must be different.");
      const sheet = await loadSheet();
      if ("error" in sheet) return fail(sheet.error);
      for (const column of [spanish_column, english_column]) {
        if (!sheet.columns.includes(column)) {
          return fail(`Column "${column}" not found. Available columns: ${sheet.columns.join(", ")}`);
        }
      }
      const es = sheet.columns.indexOf(spanish_column);
      const en = sheet.columns.indexOf(english_column);
      const products = sheet.data
        .map((r, i) => ({ row: sheet.rowNumbers[i], spanish: r[es] ?? "", english: r[en] ?? "" }))
        .filter((p) => normalize(p.spanish) !== ""); // no Spanish name: nothing to compare

      const groups = new Map<string, typeof products>();
      for (const p of products) {
        const key = normalize(p.spanish);
        const group = groups.get(key);
        if (group) group.push(p);
        else groups.set(key, [p]);
      }
      const repeated = [...groups.values()]
        .filter((g) => g.length > 1)
        .sort((a, b) => b.length - a.length);

      const empty = products.filter((p) => normalize(p.english) === "");
      const same = products.filter((p) => normalize(p.english) === normalize(p.spanish));
      const untranslated = [...empty, ...same];
      const copies = products.filter((p) => normalize(p.spanish).includes("(copia)"));

      const result = {
        totalRows: sheet.data.length,
        rowsWithoutSpanishName: sheet.data.length - products.length,
        repeatedNames: {
          names: repeated.length,
          rows: repeated.reduce((sum, g) => sum + g.length, 0),
          examples: repeated.slice(0, MAX_EXAMPLES).map((g) => ({
            spanish: g[0].spanish,
            count: g.length,
            rows: g.slice(0, MAX_EXAMPLES).map((p) => p.row),
          })),
        },
        possiblyUntranslated: {
          note: "Brand names can be correct even if both languages are the same.",
          rows: untranslated.length,
          emptyEnglish: empty.length,
          sameAsSpanish: same.length,
          examples: untranslated.slice(0, MAX_EXAMPLES),
        },
        copies: {
          rows: copies.length,
          examples: copies.slice(0, MAX_EXAMPLES).map(({ row, spanish }) => ({ row, spanish })),
        },
      };
      return { content: [{ type: "text" as const, text: JSON.stringify(result) }] };
    },
  );

  return server;
}

serveStdio(createServer, {
  onerror: (error) => console.error("MCP server error:", error),
});
console.error("ops-demo MCP server running on stdio");
