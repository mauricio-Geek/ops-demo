# Learnings

## Check the Slack webhook URL early

- **What happened:** I set `SLACK_WEBHOOK_URL` to the wrong URL.
- **Problem:** The error was not clear. It did not say that the URL was wrong.
- **Fix:** We added a check. The URL must start with `https://hooks.slack.com/`.
  If it does not, the tool stops and says what is wrong. It never shows the URL, because the URL is a secret.

## Read the request again before sending it

- **What happened:** I asked for a country tool that accepts "up to 3 letters". I wanted to say "up to 3 countries".
- **Problem:** The tool accepted codes with 1 to 3 letters. The API only knows codes with 2 letters, so `ECU` returned `null`, and it was not clear that the code was wrong.
- **Fix:** Now the code must have exactly 2 letters. Other codes get a clear error. For 3 countries, the agent calls the tool 3 times.
