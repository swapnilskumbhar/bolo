# Bolo for Android

Two ways to get Bolo on an Android phone as an app. Both use the same web app in `../public`.

| | Web wrapper (TWA) | Bolo app (Capacitor, this folder) |
|---|---|---|
| What it runs | the live site, inside Chrome | the files in `../public`, bundled in the APK |
| Hearing | Chrome (needs internet) | **Vosk** small Hindi model, on the phone |
| Speaking | Chrome / the phone's voice | **Piper** Hindi voice through sherpa-onnx, on the phone |
| Data | the browser's localStorage | **SQLite** (`bolo.db`) in the app's private storage |
| Internet | needed | not used: the APK has no internet permission |
| Updates | automatic, whenever the site is pushed | rebuild and reinstall the APK |
| Package | `io.github.swapnilskumbhar.bolo` | `io.github.swapnilskumbhar.bolo.app` |

## How the Bolo app works

The web app is unchanged except where it talks to the phone. Three small Capacitor plugins
live in `android/app/src/main/java/io/github/swapnilskumbhar/bolo/app/`:

- **BoloSpeech** (Vosk): listens to the mic at 16 kHz and sends the words as they are recognised
  (`partialResults`), then the final text and other readings. `public/js/speech.js` uses it.
- **BoloVoice** (sherpa-onnx + Piper `hi_IN-priyamvada-medium`, int8): speaks a sentence and
  resolves when it has finished playing. The voice reads Roman letters as English, so
  `public/js/translit.js` turns Bolo's Hinglish replies into Devanagari first.
- **BoloDb** (SQLite): a key-value table holding the same keys the website keeps in
  localStorage. `public/js/storage.js` loads it into memory at start-up and writes every change
  through. Data from an older install's localStorage is copied in on first start.

The models ship inside the APK and are copied to the app's private storage on first start
(a few seconds, once per install or update). The app does not call the Bolo server: the
AI/cloud fallbacks are website-only.

Android's cloud auto-backup is off (`allowBackup="false"`), so the khata stays on the phone.
Use Bolo's own **💾 Backup** to move it to a new phone.

## Set up a Mac (once)

```sh
brew install openjdk@17
# Android command-line tools, then the SDK pieces Capacitor 6 needs:
mkdir -p ~/Library/Android/sdk/cmdline-tools
curl -LO https://dl.google.com/android/repository/commandlinetools-mac-15641748_latest.zip
unzip commandlinetools-mac-*_latest.zip && mv cmdline-tools ~/Library/Android/sdk/cmdline-tools/latest
export JAVA_HOME=/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home
yes | ~/Library/Android/sdk/cmdline-tools/latest/bin/sdkmanager --licenses
~/Library/Android/sdk/cmdline-tools/latest/bin/sdkmanager "platform-tools" "platforms;android-34" "build-tools;34.0.0"
echo "sdk.dir=$HOME/Library/Android/sdk" > android/local.properties
```

## Build

```sh
export JAVA_HOME=/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home
export PATH="$HOME/Library/Android/sdk/platform-tools:$PATH"
cd native
npm install          # first time only
npm run models       # first time only: Vosk model, Piper voice, sherpa-onnx library (~160 MB, checksummed)
npm run build:debug  # copies ../public into the app and builds
npm run install:phone
```

The APK is `android/app/build/outputs/apk/debug/app-debug.apk` (about 110 MB: the two models
are 80 MB of it). Only ARM phones are built (`arm64-v8a`, `armeabi-v7a`), not x86 emulators.

## Release build and signing

The original release key is `bolo-release.keystore` (alias `bolo`) on the first build machine
(`E:\android-tools`). **Back it up.** An installed app can only be updated by an APK signed
with the same key; otherwise it must be uninstalled first, which deletes its data.

```sh
cd native && npm run build:release
BT=~/Library/Android/sdk/build-tools/34.0.0
$BT/zipalign -f -p 4 android/app/build/outputs/apk/release/app-release-unsigned.apk ../apk/aligned.apk
$BT/apksigner sign --ks /path/to/bolo-release.keystore --ks-key-alias bolo --out ../apk/Bolo-app.apk ../apk/aligned.apk
```

## Install on a phone

- **USB:** on the phone, Settings → About phone → tap *Build number* 7 times; then Settings →
  Developer options → turn on *USB debugging*. Plug it in, allow the computer, then `npm run install:phone`.
- **Without a cable:** send the APK to the phone (WhatsApp to yourself, or Drive), open it,
  and allow "Install unknown apps" when Android asks.

The first time you tap the mic, allow the microphone.

## Logs

```sh
adb logcat -s BoloSpeech BoloVoice Capacitor/Console
```

## Licences of the bundled models

- Vosk `vosk-model-small-hi-0.22`: Apache 2.0.
- Piper `hi_IN-priyamvada-medium`: trained on data under **CC BY-NC-SA 4.0 (non-commercial)**.
  The other Hindi Piper voices are `pratham` (same licence) and `rohan` (IIT Madras IndicTTS
  licence). Check the licence before selling the app; to change the voice, edit `VOICE` in
  `scripts/fetch-models.sh` and `VOICE_FILE` in `BoloVoicePlugin.java`.

## Bolo AI (a second app, for testing)
`cd android && ./gradlew assembleAi` builds **Bolo AI** beside the normal app (`…bolo.app.ai`, files in `app/src/ai`).
It has internet permission and sends sentences the rules can't finish (the text and the customer names, never audio) to OpenAI.
Tap the label at the top to enter an OpenAI key; it is kept on the phone and is never in the APK. The normal app is unchanged: no internet permission, no AI.
