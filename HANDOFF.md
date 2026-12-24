# Handoff: Animal Sounds

Paused 24 December 2026. Read `AGENTS.md` first for the Expo rules.

## Where things stand

- **Live:** https://animal-sounds.mattcreates.co.za (web app and recognition server, one Vercel project). Every push to `main` deploys to production. Last pushed commit: `3befbab`.
- **Android:** APK built with the live address, not yet run on a real phone.
  https://expo.dev/accounts/msolarmp/projects/animal-sounds/builds/815a9366-3d90-4d68-a516-ef73a028a363
- **iPhone:** the live site can be added to the home screen. Not yet tested on a real phone.
- **Not committed or pushed (waiting for the owner's yes):** new icons, `public/`, `eas.json`, Android settings in `app.json`, `expo-asset` in the package files, and this file.

## Training: one step left

Everything is in `C:\Projects\React Native\animal-sounds-training` (about 17 GB, mostly audio; not in git).
All downloads and embeddings are finished. No training is running.

| Type | BirdNET -> with own model, right first time | Decision |
|---|---|---|
| Mammal | 38.2% -> 41.0%; separate clips 37 -> 42 of 64 | Live (`server/models/mammal.npz`) |
| Amphibian | 53.3% -> 54.8%; separate clips 20 -> 19 of 28 | BirdNET; own model kept in `train/unused/` |
| Insect | 41.8% -> 41.1% | BirdNET |
| Reptile | no gain, too few recordings | BirdNET |
| Bird | 75.6%, no own model planned | BirdNET |

**What's left is the router**, which works out the animal type when the user picks "Any animal". It targets the
original complaint: other animals coming back as birds. It had just started when we paused, so it has no result yet.

Run it in Git Bash (reads saved embeddings, downloads nothing):

```bash
cd "/c/Projects/React Native/animal-sounds-training/train"
../venv/Scripts/python -u router.py > router.log 2>&1; grep -vE "absl|oneDNN" router.log
```

1. The last line says `DEPLOY` or `KEEP OLD ROUTING`. That compares averages only: also read the per-type lines, and
   check that birds don't get much worse and that noise isn't named as an animal.
2. If it wins, test "Any animal" on the separate clips (`clips*.json`), before and after. `indep.py` does this for
   mammals only and needs adapting: load all models and compare `rankings["any"]` (check the `ANY` constant in
   `server/recognizer.py`). The frog model won in training and lost here, so don't skip this.
   Existing usage, from `server/`: `.venv/Scripts/python ../../animal-sounds-training/indep.py "C:/Projects/React Native/animal-sounds-training"`
3. If it still wins, copy **all six** files (`router` and the five types) from `train/out/` to `server/models/`. The
   server ignores the router's combined ranking unless every type has a file.
4. Run the server tests, try it locally, then ask the owner before pushing.

Training scripts, in order: `collect.py` (download), `bird_test.py` (2026 bird tests), `embed.py`, `train.py <type>`,
`router.py`; shared code in `common.py`. To rerun amphibians as decided, set `KEEP_BIRDNET=amphibian`.
Test recordings are from 2026 and from people not in the training set. Keep it that way.
`clips2.json` lists 96 files that aren't on disk; the tests skip them.

## Still to do

Needs the owner:
- Yes to commit and push the changes above.
- Test the Android app and the iPhone home-screen app on real phones, on mobile data.
- Add a Vercel firewall rate limit: `/v1/identify`, 10 requests per 60 seconds per IP.

Suggested, not yet approved:
- Save recordings made without signal and identify them later. Matters most for use in the wild.
- Privacy notice, and credits for BirdNET and iNaturalist.
- More bison recordings from other sources. The owner's bison clip still comes back as Northern Elephant Seal, with bison second.
- Replace the Expo placeholder iOS icon (`assets/expo.icon`).

## Rules and gotchas

- Commit or push only when the owner says so. Keep it free: no paid plans.
- Installed apps depend on the server. Within `/v1` only add; never change or remove.
- Recordings are never stored on the server. `server/clips` holds the owner's own recordings: leave it alone.
- The server must stay small for Vercel: onnxruntime and NumPy, no SciPy or `birdnet` package.
- Don't run `vercel deploy` from this folder, as it tries to upload ignored files. Push to git.
- Don't run two `npx eas-cli` commands at once; it corrupts the npx cache.

## Run and check

```bash
npm run server                         # recognition server, port 8000
npx expo start --port 8081             # app; don't set CI=1
npx @expo/agent-cli typecheck
npx expo lint
cd server && .venv/Scripts/python -m pytest -q    # 23 tests
```
