# ops-demo

A small MCP server in TypeScript (stdio). It gives an AI agent eight tools:

| Tool | What it does |
|---|---|
| `github_list_issues` | Lists open issues of a public GitHub repository (REST API) |
| `slack_post_message` | Posts a short message to Slack (incoming webhook) |
| `sheet_read_rows` | Reads rows of a Google Sheet shared by link (CSV export) |
| `sheet_count_by` | Counts the rows of the same sheet for each value of one column |
| `sheet_audit` | Finds repeated, possibly untranslated and copied product names in the same sheet |
| `sheet_search` | Finds product names in the same sheet, even with spelling mistakes |
| `country_info` | Gets the name, capital, currencies and languages of a country (GraphQL API) |
| `city_weather` | Gets the temperature, today's rain and a recommendation to go out for a city |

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

`sheet_search` looks for a Spanish product name in all rows and never changes the sheet. Parameters:

- `query`: the Spanish name, or some words of it.
- `spanish_column` and `english_column`: the exact column names.
- `limit`: how many results to return, from 1 to 20. Default: 5.

It ignores accents, upper/lower case and extra spaces. It accepts 1 spelling mistake in words of 4 to 7 letters, and 2 in longer words.
Numbers and shorter words must be exact. It does not know synonyms.

The code only finds the rows. The AI agent suggests the real English term, so a person should check it.

`country_info` uses the public API `countries.trevorblades.com`. It needs no key. It has one required parameter:

- `code`: the two-letter country code, for example `EC`. Lower case also works.

The code must have exactly 2 letters; anything else is an error. If the code does not exist, the result is `null`.
Each call returns one country. For more countries, the agent calls the tool once for each code.
Currencies are codes, for example `USD`. The API does not say which languages are official, and its list can be incomplete.

`city_weather` uses two public Open-Meteo APIs: one finds the city, the other gives the weather. They need no key. Parameters:

- `city`: the city name only, for example `Quito`.
- `country` (optional): the two-letter country code. Use it when many cities have the same name, for example `San José` and `CR`.

It returns the current temperature, today's highest chance of rain, today's total rain in millimeters, a recommendation and the rule.
The code decides the recommendation, not the AI agent:

| Chance of rain today | Rain today | Recommendation |
|---|---|---|
| Less than 60 % | Any | Sí salir |
| Any | Less than 1 mm | Sí salir |
| 60 % or more | 1 to 5 mm | Salir con precaución |
| 60 % or more | More than 5 mm | NO salir |

If the city does not exist, the result is `null`. If the API does not give one of the two values, only the recommendation is `null`. Snow also counts as rain.

**Limitation:** the rule uses the rain of the whole day (from 00:00 to 24:00, local time), not the rain from now on.
If it rained a lot in the morning and the afternoon is dry, the tool can still say `NO salir`.
It also does not say at what time it will rain. This is a simple rule for learning, not a safety warning.

## Security

- Secrets come from environment variables only.
- Inputs are validated and requests time out after 10 seconds.
- Issue titles and sheet rows are untrusted text. Review any message before the agent sends it to Slack.

## Status

This is a learning project. It started from an AI-generated skeleton.
Tested from Claude Code: listing GitHub issues (`github_list_issues`), Slack delivery (`slack_post_message`), reading a Google Sheet (`sheet_read_rows`), counting rows by column (`sheet_count_by`), auditing the sheet (`sheet_audit`), searching it (`sheet_search`), getting country data (`country_info`) and getting the weather (`city_weather`).
Not tested yet: the Docker image.
