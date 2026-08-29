# GitHub App setup

The platform talks to GitHub as a **GitHub App**, not as a user. The app is what
lets it comment on pull requests, set commit statuses, and clone private
repositories, and it is installed per repository or per organisation.

None of this is required to build previews. With no app configured the webhook
endpoint still works, builds still run, and the dashboard still shows them — the
platform just stays silent on the pull request. Everything below is what turns
that silence into the feedback loop.

You need about ten minutes, and admin rights on the account or organisation that
owns the test repository.

---

## 1. Register the app

Go to **Settings → Developer settings → GitHub Apps → New GitHub App**
(`https://github.com/settings/apps/new`; for an organisation,
`https://github.com/organizations/<org>/settings/apps/new`).

| Field | Value |
|---|---|
| **GitHub App name** | Anything unique — `preview-platform-<yourname>` |
| **Homepage URL** | `http://localhost:5173` is fine for development |
| **Webhook URL** | Your public webhook endpoint — see [step 2](#2-get-webhooks-to-your-machine) |
| **Webhook secret** | Generate one and keep it; this becomes `GITHUB_WEBHOOK_SECRET` |

Uncheck **Expire user authorization tokens** only if you know you need to; the
platform never uses user tokens.

### Permissions

Under **Permissions → Repository permissions**, set exactly these three. Nothing
else is needed, and asking for more makes the app harder to get installed:

| Permission | Access | Why |
|---|---|---|
| **Contents** | Read-only | Cloning the pull request's head commit |
| **Pull requests** | Read and write | Posting and editing the preview comment |
| **Commit statuses** | Read and write | The `preview-platform` check on the PR |

### Events

Under **Subscribe to events**, tick **Pull request**. That single event carries
`opened`, `reopened`, `synchronize` (a new push to the branch) and `closed`,
which is the whole lifecycle the platform reacts to.

### Installation target

For a personal test repository, choose **Only on this account**.

Create the app.

---

## 2. Get webhooks to your machine

GitHub has to reach the API at `POST /api/github/webhook`. On a laptop that
means a tunnel. [smee.io](https://smee.io) is the least work:

```bash
# Visit https://smee.io/new, copy the channel URL, then:
npx smee-client --url https://smee.io/<your-channel> --path /api/github/webhook --port 3001
```

Leave that running and set the app's **Webhook URL** to the smee channel URL.

`ngrok http 3001` works the same way; use `https://<subdomain>.ngrok-free.app/api/github/webhook`
as the webhook URL instead.

To verify the plumbing before going further, hit **Redeliver** on the app's
**Advanced → Recent Deliveries** tab and watch for a `ping` in the API log.

---

## 3. Generate the private key

On the app's settings page, scroll to **Private keys** and choose
**Generate a private key**. A `.pem` file downloads — GitHub keeps only the
public half, so if you lose it you generate a new one.

The key is multi-line PEM and env vars are single-line, so escape the newlines:

```bash
# macOS/Linux
awk '{printf "%s\\n", $0}' your-app.private-key.pem
```

```powershell
# Windows PowerShell
(Get-Content your-app.private-key.pem -Raw) -replace "`r?`n", "\n"
```

Paste the result into `.env`, in double quotes:

```
GITHUB_PRIVATE_KEY="-----BEGIN RSA PRIVATE KEY-----\nMIIEow...\n-----END RSA PRIVATE KEY-----\n"
```

A literal multi-line PEM works too if your loader handles it; the platform
accepts either and converts `\n` back to real newlines.

---

## 4. Configure the platform

From the app's settings page, copy the **App ID** (top of the page).

```
GITHUB_APP_ID=123456
GITHUB_PRIVATE_KEY="-----BEGIN RSA PRIVATE KEY-----\n...\n-----END RSA PRIVATE KEY-----\n"
GITHUB_WEBHOOK_SECRET=the-secret-you-generated-in-step-1
DASHBOARD_URL=http://localhost:5173
```

Both the API and the worker read these: the API posts the first comment when a
build is queued, and the worker updates it as the build progresses. In
`infra/docker-compose/docker-compose.yml` both services already pass them
through from your shell or from a `.env` beside the compose file.

`DASHBOARD_URL` is the link target in the comment, so it must be reachable from
a **browser** — not from inside a container.

Restart the API and worker. On boot the API logs a warning if the webhook secret
is missing and another if the app credentials are missing, so an unconfigured
setup is never silent.

---

## 5. Install it on a test repository

On the app's page, **Install App** → pick the account → **Only select
repositories** → choose your test repository.

The repository needs a `Dockerfile` that serves HTTP, and optionally a
`preview.yaml`. `examples/vite-react` in this repository is a working minimal
target — copy it into a fresh repository if you do not have one handy.

---

## 6. Verify the loop

Open a pull request against the test repository. In order, you should see:

1. **Within seconds** — a comment on the PR saying the preview is queued, and a
   pending `preview-platform` status in the PR's checks area.
2. **While it builds** — the same comment, edited, saying it is building. There
   should never be a second comment.
3. **When it finishes** — the comment carries the preview URL and an expiry, and
   the status turns green and links to the preview.

Then push another commit: the previous deployment is superseded and the comment
tracks the new one. Close the PR: the preview is destroyed and the comment says
so.

### When it does not work

| Symptom | Cause |
|---|---|
| No delivery in **Advanced → Recent Deliveries** | Wrong webhook URL, or the app is not installed on that repository |
| Delivery shows `401`/`403` | `GITHUB_WEBHOOK_SECRET` does not match the app's secret |
| Delivery shows `200` but nothing happens on the PR | App credentials missing — check the API's boot warnings |
| `Resource not accessible by integration` in the logs | A permission was not granted; change it on the app, then **accept the request** on the installation |
| Comment appears but the status never does | Commit statuses permission is read-only |
| Private repository fails at clone | The installation does not include that repository |

A permission added after installation is **not** applied until the installation
owner accepts it — GitHub emails a review request, and the app's installation
page shows the pending change.

---

## What the platform does with the credentials

- **Installation tokens** are minted per installation, cached in memory, and
  refreshed by Octokit before they expire. They live for an hour.
- **Cloning a private repository** injects a token into the clone URL as
  `x-access-token`. Git echoes the remote URL in its error messages, so
  `GitService` strips credentials out of any failure before it reaches a log
  line or a PR comment.
- **Every GitHub call is best-effort.** A build that succeeds but fails to
  comment is still a success; the failure is logged and the preview is
  unaffected.
- **The private key never leaves the process** that holds it. Nothing writes it
  to the database, and no request carries it.
