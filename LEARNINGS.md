# Learnings

## Check the Slack webhook URL early

- **What happened:** I set `SLACK_WEBHOOK_URL` to the wrong URL.
- **Problem:** The error was not clear. It did not say that the URL was wrong.
- **Fix:** We added a check. The URL must start with `https://hooks.slack.com/`.
  If it does not, the tool stops and says what is wrong. It never shows the URL, because the URL is a secret.
