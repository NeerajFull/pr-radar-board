# PR Tracker

A live board of your GitHub pull requests and the PRs you review, grouped by Jira ticket.

- **My PRs**: PRs you opened or are assigned to, from the repositories you add.
- **PRs you review**: open PRs where your review is requested or you already reviewed.
- PRs with the same Jira key sit in one card. Your repository order sets first, second, and so on (for example, Frontend then Backend).
- For a chain of PRs on one ticket, only the top PR shows, with a "+N lower in chain" note.
- Updates every 30 seconds while the tab is open, without a page reload.

Built with React, Vite, Tailwind CSS, and shadcn/ui. The hosted version runs on Cloudflare Pages with Sign in with GitHub.

## Statuses

**My PRs**

| Status | Meaning | Your next step |
| --- | --- | --- |
| Comments to fix | Unresolved review comments, and you have not pushed since | Fix the comments |
| Needs reviewer | No one is asked to review | Give it for review |
| Fixes pushed | You pushed after the last review, comments still open | Ask for a re-review |
| Reviewed, no open comments | Reviewed, nothing open, not approved | Ask for approval |
| Re-review in progress | A past reviewer is asked again | Wait |
| Review in progress | A reviewer is asked, no review yet | Wait |
| Approved | Approved | Merge |
| Draft | PR is a draft | Mark ready for review |
| Deployed to staging | Merged into `release/staging` | Wait for the release to master |

**PRs you review**

| Status | Meaning | Your next step |
| --- | --- | --- |
| Your review needed | You are asked and have not reviewed | Review it |
| Your re-review needed | You are asked again after reviewing | Check the fixes and review again |
| Author pushed changes | New commits since your last review | Check the fixes |
| Waiting on author | Your comments are not addressed yet | Wait |
| You approved | You approved | Wait for merge |

PRs from `release/*` branches are hidden. PRs merged to master (directly, or through a later `release/staging` release) are hidden. PRs in staging show for 14 days after merge.

## Run it on your laptop

Uses your own `gh` login, so no sign-in is needed.

1. Install [Node.js](https://nodejs.org) 20 or newer and the [GitHub CLI](https://cli.github.com).
2. Sign in to GitHub: `gh auth login` (choose GitHub.com, HTTPS, and log in with a web browser).
3. Get the code, install, and start:
   ```bash
   gh repo clone NeerajFull/pr-radar-board
   cd pr-radar-board
   npm install
   npm start
   ```
4. Open http://localhost:4777, click **Repositories**, and add the repos you work in.
5. To get updates later: `git pull`, then `npm install` and `npm start` again.

Keep the terminal open while you use the board. Stop it with Ctrl+C.

For UI work: run `npm run server` in one terminal and `npm run dev` in another, then open http://localhost:5173.

## Host it (free, Cloudflare Pages)

### 1. Create a GitHub App

GitHub → Settings → Developer settings → GitHub Apps → **New GitHub App**.

- **Homepage URL**: your Pages URL, for example `https://pr-tracker.pages.dev`
- **Callback URL**: `https://pr-tracker.pages.dev/api/auth/callback`
- **Expire user authorization tokens**: on
- **Webhook**: off
- **Repository permissions**: Pull requests: Read, Checks: Read, Commit statuses: Read, Metadata: Read
- **Where can this app be installed**: Any account, so it can be installed on your organisation

After you create it, note the **Client ID** and generate a **client secret**.

Then install the app on the organisation that owns your repos. If you are not an org admin, GitHub sends the admin an install request. Until the app is installed there, those repos cannot be added.

### 2. Deploy to Cloudflare Pages

1. Push this repository to GitHub.
2. Cloudflare dashboard → Workers & Pages → Create → Pages → connect the repository.
3. Build command `npm run build`, output directory `dist`.
4. Settings → Variables and secrets, add:
   - `GITHUB_CLIENT_ID`
   - `GITHUB_CLIENT_SECRET` (as a secret)
   - `SESSION_SECRET` (as a secret): a random string of 32 or more characters, for example from `openssl rand -hex 32`
5. Redeploy. Share the `*.pages.dev` link.

### How sign-in is kept safe

- The GitHub token never reaches the browser's JavaScript. It sits in an encrypted, `HttpOnly`, `Secure`, `SameSite=Lax` cookie.
- The app only has read access, and only to repos where it is installed.
- Each person's repo list lives in their own browser.

To test the hosted version locally, put the three variables in `.dev.vars` and run `npm run preview:cf`.

## Settings

`public/config.json`: refresh interval, days to show merged PRs, and the Jira link base.

## Tests

```bash
npm test
```
