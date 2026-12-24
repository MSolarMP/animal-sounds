# Animal Sounds

Like Shazam, but for animals. Tap to listen for up to 10 seconds, and the app names the animal, plays back the isolated call and shows a photo and facts.

- **App** (`src/`): Expo and React Native, for Android and iPhone. Also runs in a browser.
- **Server** (`server/`): Python. Recognises the animal, reduces the background noise and looks up species information.

## Set up

Needs Node 22, Python 3.12 and about 2 GB of disk space.

```powershell
npm install
py -3.12 -m venv server\.venv
server\.venv\Scripts\python -m pip install -r server\requirements-dev.txt
server\.venv\Scripts\python server\fetch_models.py   # about 190 MB
```

## Run

In two terminals:

```powershell
npm run server
npm start        # scan the QR code with Expo Go, or press w for the browser
```

The phone must be on the same Wi-Fi as the computer, and Windows Firewall must allow Python on that network. To use a server elsewhere, set `EXPO_PUBLIC_API_URL`.

## Check

```powershell
npx tsc --noEmit
npm run lint
server\.venv\Scripts\python -m pytest server
```

## Hosting

The website and the recognition server run together on Vercel's free plan, set up in `vercel.json`. `/v1` goes to the server and everything else to the website. The server keeps no recordings: they stay on the phone or in the browser.

Every push to `main` puts a new version live. Other branches get a private preview. Phone apps must be built with `EXPO_PUBLIC_API_URL` set to the website's address.

New models only need a push. Installed apps keep working as long as `/v1` is only added to.

## How it works

1. The app records uncompressed audio, as compression removes detail from calls.
2. [BirdNET 3.0](https://birdnet.cornell.edu) scores the recording against 11,709 species: mostly birds, plus insects, frogs, mammals and reptiles. Each kind of animal is ranked separately, so a quiet mammal can still be found behind a loud bird.
3. The BirdNET geo model nudges the ranking towards species reported near the user (rounded to about 1 km).
4. The server cuts out the part with the call and turns down steady noise. It can't separate two animals that call at the same moment.
5. Photos and facts come from iNaturalist.

The score thresholds are in `server/recognizer.py`.

## Before a public release

- Write a privacy policy: the app records sound and can send an approximate location.
- Check the BirdNET and iNaturalist terms. Many iNaturalist photos are for non-commercial use only.
