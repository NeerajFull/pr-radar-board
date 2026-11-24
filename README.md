# PR Tracker

A live board of your own GitHub pull requests. It groups PRs by Jira ticket and shows where each PR is in review.

- Shows PRs you opened or are assigned to, only from the repositories you add.
- PRs with the same Jira key sit together. The repository order you set decides first, second, and so on (for example, Frontend then Backend).
- For a chain of PRs on one ticket, only the top PR shows, with a "+N lower in chain" note.
- Updates every 30 seconds without a page reload.

Each person runs their own copy. It uses your own GitHub login, so you only ever see your own PRs.

## Setup (once)

1. Install [Node.js](https://nodejs.org) 20 or newer.
2. Install the [GitHub CLI](https://cli.github.com) and sign in:
   ```bash
   gh auth login
   ```
3. Get the code:
   ```bash
   git clone <this repository's link>
   cd pr-tracker
   ```

## Run

```bash
npm start
```

Open http://localhost:4777. Click **Repositories** and add each repo you work in (for example `Adaptavant/Formcreator_V2`, label `Frontend`). Your repo list is saved in `settings.json` on your machine only.

## Statuses

| Status | Meaning | Your next step |
| --- | --- | --- |
| Comments to fix | A reviewer left comments that are still unresolved, and you have not pushed since | Fix the comments |
| Needs reviewer | No one is asked to review yet | Give it for review |
| Fixes pushed | You pushed commits after the last review, comments still open | Ask for a re-review |
| Reviewed, no open comments | Reviewed, nothing open, not approved | Ask for approval |
| Re-review in progress | A past reviewer is asked to review again | Wait |
| Review in progress | A reviewer is asked, no review yet | Wait |
| Approved | Approved | Merge |
| Draft | PR is a draft | Mark ready for review |
| Deployed to staging | Merged into `release/staging` | Wait for release to master |
| Merged to master | Merged into the default branch, or its `release/staging` merge reached it | — |

PRs from `release/*` branches (release merges) are hidden. Merged PRs show for 14 days.

## Settings

`config.json` holds shared defaults: port, refresh interval, how many days to show merged PRs, and the Jira link base. Set `PORT=5000 npm start` to use another port.

## Tests

```bash
npm test
```
