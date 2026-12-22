# ops-demo

A small MCP server in TypeScript (stdio). It gives an AI agent five tools:

| Tool | What it does |
|---|---|
| `github_list_issues` | Lists open issues of a public GitHub repository (REST API) |
| `slack_post_message` | Posts a short message to Slack (incoming webhook) |
| `sheet_read_rows` | Reads rows of a Google Sheet shared by link (CSV export) |
| `sheet_count_by` | Counts the rows of the same sheet for each value of one column |
| `sheet_audit` | Finds repeated, possibly untranslated and copied product names in the same sheet |

## Run it

Requires Node.js 22 or newer.

    npm install
    npm run build

Open Claude Code in this folder and approve the `ops-demo` server (see `.mcp.json`).
Then ask: "List 3 open issues from nodejs/node".

For Slack, set the `SLACK_WEBHOOK_URL` environment variable before you start Claude Code.
Never commit it.

For Google Sheets, set `SHEET_ID` to the ID from the sheet URL (not the full URL).
The sheet must be shared as "Anyone with the link: Viewer", so do not use private data.

`sheet_read_rows` has two optional parameters:

- `limit`: how many rows to return, from 1 to 20. Default: 5.
- `offset`: how many rows to skip, not counting the column names. Default: 0.
  For example, `limit: 20, offset: 20` returns rows 21 to 40. After the last row, the result is an empty list.

`sheet_count_by` has one required parameter:

- `column`: the exact column name, for example `Status`. Upper and lower case matter.
  The code counts all rows of the sheet. It returns the 50 most frequent values and says how many values are not shown.

`sheet_audit` has two required parameters:

- `spanish_column`: the exact name of the column with the Spanish name.
- `english_column`: the exact name of the column with the English name.

It checks all rows and never changes the sheet. For each problem it returns the total and up to 10 examples with their row numbers:

- Repeated Spanish names. Upper/lower case and extra spaces are ignored.
- Possibly untranslated names: the English name is empty or the same as the Spanish name. Brand names can be correct.
- Spanish names that contain `(copia)`.

## Security

- Secrets come from environment variables only.
- Inputs are validated and requests time out after 10 seconds.
- Issue titles and sheet rows are untrusted text. Review any message before the agent sends it to Slack.

## Status

This is a learning project. It started from an AI-generated skeleton.
Tested from Claude Code: listing GitHub issues (`github_list_issues`), Slack delivery (`slack_post_message`), reading a Google Sheet (`sheet_read_rows`), counting rows by column (`sheet_count_by`) and auditing the sheet (`sheet_audit`).
Not tested yet: the Docker image.
