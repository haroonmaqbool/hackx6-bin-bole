# Deploying

Bin Bole runs on Azure, so the phone and the operator can open it without the laptop.

The address is not written here, because calls spend our voice and AI credits. Find it in the Azure portal: open the
app, then **Overview → Default domain**. The user page is `/user.html` and the operator page is `/operator.html`.
Do not post the link publicly.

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
- **Never deploy during a demo.** The app keeps calls in progress in memory, so a deploy or a restart ends every one of them. Ended calls are saved to Supabase and stay.
- One instance only. Do not scale out: a second instance would not know about the call.
- `main` is the live app: deploys come from `main` only. Work happens on other branches and reaches `main` by pull request.
- Never contact real 1122 or 15 from the hosted app.

## Settings

The keys live in Azure, not in git: open the app, then **Settings → Environment variables**. `.env` is never uploaded.
Changing a setting restarts the app. `DEMO_PIN` must be set here: without it the whole demo is open to anyone.

| Name                                                              | Notes                                                                               |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `GEMINI_API_KEY`                                                  | Required                                                                            |
| `AZURE_SPEECH_KEY`, `AZURE_SPEECH_REGION`                         | Required: Azure hears the operator                                                  |
| `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID`                       | Required                                                                            |
| `ANTHROPIC_API_KEY`, `CLAUDE_MODEL`                               | Required                                                                            |
| `VOICE`                                                           | `elevenlabs`                                                                        |
| `UPLIFTAI_API_KEY`, `UPLIFTAI_VOICE_ID`                           | Optional                                                                            |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` | Required: operator sign-in and saved calls. Without them the desk is open to anyone |
| Retell keys                                                       | Not set on purpose: Retell is off on the host                                       |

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

2. Sign in to Azure in the browser, then send the zip to `/api/zipdeploy?isAsync=true` on the app's
   deploy host. That is the default domain with `.scm` added after its first part.
3. Open `/api/deployments/latest` on the same host. Status `4` means it succeeded.

With the Azure CLI, steps 2 and 3 are one command. It needs `az login`, and the CLI is not installed on the team laptop yet.

```sh
az webapp deploy --resource-group bin-bole --name bin-bole --src-path bin-bole.zip --type zip
```

## Deploy automatically

**Prepared, not active, never run.** [`.github/workflows/azure.yml`](../.github/workflows/azure.yml) deploys every push
to `main` after the tests pass. It stays skipped until the first two things here are done, and its last check fails without the third:

1. A deploy identity is made in Azure, with a federated credential for the repo `haroonmaqbool/bin-bole-dev`, branch
   `main`, and the **Website Contributor** role on the app. This has **not** been created yet.
2. The repository owner adds three repository variables from that identity: `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`,
   `AZURE_SUBSCRIPTION_ID`. The repo is under Haroon's account, and collaborators cannot change its settings.
3. The owner adds the repository secret `APP_URL`: `https://` and the default domain, with no slash at the end.

## After every deploy

The first request can take up to a minute, and may answer 404 while the app starts.

1. `/launch.html` asks for the PIN. If it shows the code at once, `DEMO_PIN` is not set and anyone can spend credits.
   Enter the PIN in this browser before the next steps.
2. `/config` lists `elevenlabs` under `voices`.
3. `/speech-sdk.js` loads and `/speech-token` answers with a token: live listening needs both.
4. Place a test call from start to end: tap pictures on the user page, accept on the operator page, then ask one typed
   and one spoken question.

## Roll back

Deploy the previous commit the same way: use `git archive <commit>` in place of `git archive HEAD`.
