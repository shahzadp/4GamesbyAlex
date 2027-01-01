# AGENTS.md — project conventions

## Builds

- Test changes are always verified with the **release** build, never just
  debug: `.\gradlew.bat :app:assembleRelease`. The owner tests on the
  release APK, so anything verified only on `assembleDebug` is effectively
  unverified.
- Release applies R8. `GameWebViewActivity$AndroidBridge` survives via
  `proguard-rules.pro`'s `@JavascriptInterface` keeps; any new bridge
  method is covered by that rule, and the release build itself is the check.
- `assembleRelease` needs the same `keystore.properties` the owner already
  has; `assembleDebug` remains the fallback for a keyless checkout.

# AGENTS.md — 4GamesbyAlex

## Universal rules (all of Alex's projects)

Full framework: `D:\GitHub-Projects\Alex-Agent-Framework` (`UNIVERSAL_RULES.md`,
`WORKFLOWS/`, `scripts/`). Global rules are also in
`C:\Users\Sikander Pc\.config\opencode\AGENTS.md`.

1. **Never install or create anything on `C:`** - tools/SDKs in `D:\dev\BuildTools\`
   and `D:\dev\SDKs\`, projects in `D:\GitHub-Projects\`, throwaway work in
   `D:\dev\Scratch\`, installers in `D:\dev\Installers\`. Always pass an explicit
   `D:` destination to package managers. Do not use `winget`/`chocolatey`.
2. **UTF-8 safety** - never read a UTF-8 file with bare `Get-Content` and write
   it back (`Set-Content` / `WriteAllLines`); that double-encodes non-ASCII text
   into gibberish. Use `[IO.File]::ReadAllText/WriteAllText` with
   `[Text.UTF8Encoding]`, or `Get-Content -Encoding UTF8` in PS7. Keep `.ps1`
   scripts ASCII-only. Verify with
   `D:\GitHub-Projects\Alex-Agent-Framework\scripts\verify-utf8.ps1`.
3. **Verify the real build** - Android: `.\gradlew.bat :app:assembleRelease`
   (never debug only); web: production build + output checks. The tested artifact
   is the exact artifact that gets published.
4. **Android test-before-publish loop** - build release APK -> send to the itel S25
   with `kdeconnect-cli -d 3c554be583dc4c8cab3e1acefb2887b6 --share <apk>`
   -> wait for the owner's explicit confirmation -> fix/rebuild/resend if needed
   -> only then commit, push, tag `vX.Y` and publish via `gh release create`.
   Never push or publish before that confirmation.
5. **GitHub hygiene** - clean tree at release, clear commit messages, tag
   `vX.Y`, release notes with version + versionCode + user-visible changes,
   verify `isDraft: false` and APK `state: uploaded` with `gh release view`.
   Web sites deploy via GitHub Pages from `main`; verify the Actions run and
   live URL.

See `WORKFLOWS/android-release.md`, `WORKFLOWS/web-github-pages.md` and
`WORKFLOWS/encoding-safety.md` in the framework repo for exact commands.

## Project-specific configuration

- **Type:** Android (Kotlin Compose + WebView + Rust Starling)
- **Build command:** `.\gradlew.bat :app:assembleRelease`
- **Artifact path:** `app\build\outputs\apk\release\app-release.apk`
- **Test device (Android):** itel S25, KDE Connect ID `3c554be583dc4c8cab3e1acefb2887b6`
- **Live site (web):** GitHub Pages (see .github\workflows\deploy.yml where present)
- **Current version / versionCode:** 1.45 / 69 (app\build.gradle.kts)
- **Project notes:** Release applies R8; keep @JavascriptInterface bridge via proguard-rules.pro. needs keystore.properties. Flappy and Pet are native Compose (Pet 3D via Filament); Chess is WebView.
