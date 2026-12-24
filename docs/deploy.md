# Deploying

Bin Bole runs on Azure, so the phone and the operator can open it without the laptop.

- User page: https://bin-bole-g2dkgrckc3c6ckf7.westus3-01.azurewebsites.net/user.html
- Operator page: https://bin-bole-g2dkgrckc3c6ckf7.westus3-01.azurewebsites.net/operator.html

Anyone with this address can use the app and spend our voice and AI credits. Do not post the link publicly.

## Where it runs

| What          | Value                                                               |
| ------------- | ------------------------------------------------------------------- |
| Service       | Azure App Service, app `bin-bole`, resource group `bin-bole`        |
| Plan          | Basic B1, 12.41 USD a month, paid from the US$200 free-trial credit |
| Region        | West US 3 (East US had zero quota on the free trial)                |
| System        | Linux, Node 22 LTS, **Always on**                                   |
| Start command | `npm start`, which runs `node --env-file-if-exists=.env server.js`  |
| Port          | Azure provides `PORT`                                               |

## Rules

- **Never click "Upgrade" in the Azure portal.** The free-trial subscription cannot charge a card unless it is upgraded.
- Application Insights and Defender were left off on purpose. Leave them off.
- **Never deploy during a demo.** The app keeps one call in memory, so a deploy or a restart ends a call in progress.
- One instance only. Do not scale out: a second instance would not know about the call.
- `main` is the live app: deploys come from `main` only. Work happens on other branches and reaches `main` by pull request.
- Never contact real 1122 or 15 from the hosted app.

## Settings

The keys live in Azure, not in git: open the app, then **Settings → Environment variables**. `.env` is never uploaded.
Changing a setting restarts the app.

| Name                                        | Notes                                         |
| ------------------------------------------- | --------------------------------------------- |
| `GEMINI_API_KEY`                            | Required                                      |
| `AZURE_SPEECH_KEY`, `AZURE_SPEECH_REGION`   | Required: Azure hears the operator            |
| `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID` | Required                                      |
| `ANTHROPIC_API_KEY`, `CLAUDE_MODEL`         | Required                                      |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`  | Required: the operators' accounts, see below  |
| `VOICE`                                     | `elevenlabs`                                  |
| `UPLIFTAI_API_KEY`, `UPLIFTAI_VOICE_ID`     | Optional                                      |
| Retell keys                                 | Not set on purpose: Retell is off on the host |

## Operator accounts

Operators sign in with an account in Supabase. Callers never sign in.
**Set both `SUPABASE_` settings before deploying this version:** without them nobody can open the operator's pages.

1. Make a project at supabase.com.
2. **Authentication → Sign In / Providers:** keep Email on, and turn **off** "Allow new users to sign up". Otherwise anyone could make an account, so the server refuses every sign-in while it is on.
3. **Authentication → Users → Add user → Create new user:** an email and a strong password for each operator, with **Auto Confirm User** on.
4. **Project Settings → API Keys:** copy the publishable key, and the project URL. The secret key is not needed: never put it here.

Removing a user in Supabase stops new sign-ins. To end a session already open (12 hours at most), restart the app.

## What is deployed

The committed files of the `main` branch plus the packages the app needs to run, without `test/` and `docs/`.
Uncommitted changes are not deployed.

## Deploy by hand

This works today, and was used for the first deploy.

1. Build the zip:

   ```sh
   mkdir /tmp/bin-bole && git archive main | tar -x -C /tmp/bin-bole
   cd /tmp/bin-bole
   npm ci --omit=dev
   rm -rf test docs
   # Only one file of the Speech SDK is served. Without the rest the zip stays under 10 MB.
   find node_modules/microsoft-cognitiveservices-speech-sdk -type f ! -name '*bundle-min.js' -delete
   zip -qr ../bin-bole.zip .
   ```

2. Sign in to Azure in the browser, then send the zip to
   `https://bin-bole-g2dkgrckc3c6ckf7.scm.westus3-01.azurewebsites.net/api/zipdeploy?isAsync=true`.
3. Open `/api/deployments/latest` on the same host. Status `4` means it succeeded.

With the Azure CLI, steps 2 and 3 are one command. It needs `az login`, and the CLI is not installed on the team laptop yet.

```sh
az webapp deploy --resource-group bin-bole --name bin-bole --src-path bin-bole.zip --type zip
```

## Deploy automatically

**Prepared, not active, never run.** [`.github/workflows/azure.yml`](../.github/workflows/azure.yml) deploys every push
to `main` after the tests pass. It stays skipped until two things are done:

1. A deploy identity is made in Azure, with a federated credential for the repo `haroonmaqbool/bin-bole-dev`, branch
   `main`, and the **Website Contributor** role on the app. This has **not** been created yet.
2. The repository owner adds three repository variables from that identity: `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`,
   `AZURE_SUBSCRIPTION_ID`. The repo is under Haroon's account, and collaborators cannot change its settings.

## After every deploy

The first request can take up to a minute, and may answer 404 while the app starts.

1. `/operator.html` and `/user.html` load.
2. `/config` lists `elevenlabs` under `voices`.
3. `/speech-sdk.js` loads and `/speech-token` answers with a token: live listening needs both.
4. The log says `login: ready`, `/operator.html` asks for a sign-in, and an operator's account opens it.
5. Place a test call from start to end: tap pictures on the user page, accept on the operator page, then ask one typed
   and one spoken question.

## Roll back

Deploy the previous commit the same way: use `git archive <commit>` in place of `git archive HEAD`.
