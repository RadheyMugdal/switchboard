# Publishing Switchboard

Takes about 30–45 minutes the first time. After that, a release is one command.

You'll need: a **Microsoft account** (VS Code Marketplace), a **GitHub account**, and **Node.js 20+** and **git** on your computer.

---

## Step 0: Test it locally first

1. In VS Code, **uninstall the old "Claude Code Accounts" extension**. Both set the same environment variable and would conflict.
2. Install `switchboard-claude-code-1.0.0-local.vsix`: Extensions → `…` → **Install from VSIX…** → reload the window.
3. The **Get started** walkthrough opens. Go through it: add an account, sign in, switch, open two terminals side by side.
   - Your accounts from the old extension aren't in the list at first. Run **Switchboard: Find Existing Account Folders** from the Command Palette and they come back with their logins.

Only continue once you're happy with how it behaves on your machine.

## Step 1: Pick your IDs

- **Publisher ID**: permanent, appears in the extension's URL. Lowercase letters, numbers and dashes, e.g. `radhey-dev`.
- **GitHub repo name**: use `switchboard-claude-code`.

Before going public, read Anthropic's trademark guidelines (anthropic.com/legal/trademark-guidelines) and make sure you're comfortable with the name. The listing already says it's unofficial and not affiliated.

## Step 2: Put the code on GitHub

1. Unzip `switchboard-claude-code-source.zip` somewhere permanent, e.g. `C:\Users\<you>\code\switchboard-claude-code`.
2. Open a terminal in that folder and fill in your details:
   ```powershell
   npm install
   npm run configure -- --publisher YOUR-PUBLISHER-ID --github YOUR-GITHUB-USERNAME --name "Your Name"
   npm test
   ```
   You should see `Integration test passed`.
3. On github.com, create a **public** repo named `switchboard-claude-code`. Don't add a README; you have one.
4. Push:
   ```powershell
   git init -b main
   git add .
   git commit -m "Switchboard 1.0.0"
   git remote add origin https://github.com/YOUR-GITHUB-USERNAME/switchboard-claude-code.git
   git push -u origin main
   ```
5. Check the **Actions** tab: the **CI** workflow should go green.

## Step 3: VS Code Marketplace

1. Go to **https://marketplace.visualstudio.com/manage** and sign in with your Microsoft account.
2. Click **Create publisher**. Use exactly the publisher ID from Step 1 as the **ID**. The **Name** is what people see, e.g. your name.
3. Set up **Trusted Publishing**, so GitHub can publish without you storing a password or token:
   - On your publisher's management page, open **Trusted Publishing** and add a policy:
     - Repository owner: your GitHub username
     - Repository: `switchboard-claude-code`
     - Workflow file: `release.yml`
     - Environment: `release`

> **If you don't see Trusted Publishing on your publisher page:** publish the first version by hand instead. On the same page click **New extension → Visual Studio Code** and upload the `.vsix` that Step 5 attaches to the GitHub release, or run `npx @vscode/vsce package` and upload that file. Updates can be uploaded the same way.

## Step 4: Open VSX (Cursor, Windsurf, Antigravity, Kiro, VSCodium)

1. Go to **https://open-vsx.org**, click **Log in**, and sign in with GitHub.
2. In your profile settings, link an **Eclipse Foundation account** (create one if asked) and accept the **Publisher Agreement**.
3. Under **Access Tokens**, create a token and copy it.
4. Create your namespace. It must be the same as your publisher ID:
   ```powershell
   npx ovsx create-namespace YOUR-PUBLISHER-ID -p YOUR-OPEN-VSX-TOKEN
   ```
5. In your GitHub repo: **Settings → Secrets and variables → Actions → New repository secret**. Name: `OVSX_PAT`. Value: the token.
6. Recommended: claim ownership of the namespace so it shows as verified. Open an issue at github.com/EclipseFdn/open-vsx.org using the "Claim namespace ownership" template. Cursor may not list unverified extensions in search.

## Step 5: Release

```powershell
git tag v1.0.0
git push origin v1.0.0
```

Open the **Actions** tab and watch the **Release** workflow. It:
1. runs all tests
2. checks the tag matches the version in `package.json`
3. publishes to the VS Code Marketplace
4. publishes to Open VSX
5. creates a GitHub release with the `.vsix` attached

The Marketplace takes a few minutes to verify a new extension before it shows up in search.

## Step 6: After it's live

- Search **Switchboard** in VS Code's Extensions view and in Cursor's, and install from the store. Uninstall your local `.vsix` copy first.
- Check that the store page shows the screenshots and the "Unofficial" note.

## Releasing an update

1. Make your changes and add a section at the top of `CHANGELOG.md`.
2. Bump the version and push the tag:
   ```powershell
   npm version patch      # 1.0.0 -> 1.0.1 (use minor for new features)
   git push --follow-tags
   ```

## If something fails

| Problem | Fix |
|---|---|
| Release fails at "Check tag matches" | The tag must equal the version in `package.json`, e.g. `v1.0.1` for `1.0.1`. Use `npm version` to keep them in step. |
| Marketplace step fails with an auth error | Check the Trusted Publishing policy: owner, repo, `release.yml` and environment `release` must match exactly. Or upload by hand (Step 3). |
| Open VSX step is skipped | The `OVSX_PAT` secret is missing. |
| Open VSX says the namespace doesn't exist | Run Step 4.4 again with the same ID as `publisher` in `package.json`. |
| Not visible in Cursor | Wait up to a day after publishing; claim the namespace (Step 4.6). |
