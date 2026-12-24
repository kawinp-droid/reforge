# Re:Forge – Goddess's Blessing

A blacksmith shop game for phones, played upright with one hand. Built with Phaser, TypeScript and Vite.
It installs from the browser to the home screen and works offline with everything it has already loaded.
Player text is in Thai.

## Commands

```bash
npm install             # once
npm run dev             # dev server; open the printed address + /reforge/
npm test                # unit tests, including the balance bot
npm run build           # type check, then build into dist/
npm run preview         # serve the build
node scripts/shots.mjs  # play check on a fresh build; pictures go to screenshots/
```

The play check needs a Chromium already downloaded for Playwright. It runs muted and takes about three minutes.

## Folders

| Path | What is in it |
| --- | --- |
| `src/core/` | Game rules, no Phaser or browser. Balance numbers are in `config.ts` and `data.ts` |
| `src/scenes/`, `src/view/` | Screens and shared drawing and sound helpers |
| `src/net/` | Login and cloud save |
| `src/store.ts` | The current game state and saving |
| `src/i18n.ts` | All player text |
| `public/` | Pictures, sounds, icons |
| `scripts/` | Play check, balance bots, art tools (`owner-art.mjs hunt` cuts the hunt's pictures, `hunt-fx.mjs` paints its gauges and marks) |
| `supabase/` | SQL for the cloud save table |
| `tests/` | Unit tests |

## Putting it live

The owner does this. `.github/workflows/deploy.yml` tests, builds and publishes to GitHub Pages.

1. On GitHub, open the repository's **Settings → Pages** and set **Source** to **GitHub Actions** (once).
2. Run `bash scripts/snapshot.sh`, then `git push origin release:main`. `main` gets one commit per release, without the
   working notes (the history of `dev` and the design documents stay on the owner's computer).
3. The game is then at `https://kawinp-droid.github.io/reforge/`.

Google login stays off until the steps in `docs/setup-login.md` (one of those notes) are done.
