# Bolo for Android

Two ways to get Bolo on an Android phone as an app. Both use the same web app in `../public`.

| | Web wrapper (TWA) | Bolo app (Capacitor, this folder) |
|---|---|---|
| What it runs | the live site, inside Chrome | the files in `../public`, bundled in the APK |
| Hearing and speaking | Chrome (needs internet) | Android's own speech recognizer and voice (can work offline if the phone has the Hindi language pack) |
| Updates | automatic, whenever the site is pushed | rebuild and reinstall the APK |
| Package | `io.github.swapnilskumbhar.bolo` | `io.github.swapnilskumbhar.bolo.app` |

## Tools (already set up on the build machine)

- JDK 17: `E:\android-tools\jdk-17*`
- Android SDK: `E:\android-tools\sdk` (platforms 34/35/36, build-tools 34)
- Release key: `E:\android-tools\bolo-release.keystore`, alias `bolo`, password in `E:\android-tools\bolo-keystore-password.txt`.
  **Back both files up somewhere safe.** Without them, an installed app can't be updated, only uninstalled and reinstalled.

## Build the Bolo app (this folder)

```powershell
$env:JAVA_HOME = (Get-ChildItem E:\android-tools -Directory -Filter 'jdk-17*').FullName
$env:ANDROID_HOME = 'E:\android-tools\sdk'
cd native
npm install          # first time only
npx cap copy android # copies ../public into the app
cd android
.\gradlew.bat assembleRelease
```

Then align and sign `android/app/build/outputs/apk/release/app-release-unsigned.apk`:

```powershell
$bt = 'E:\android-tools\sdk\build-tools\34.0.0'
& "$bt\zipalign.exe" -f -p 4 app\build\outputs\apk\release\app-release-unsigned.apk ..\..\apk\aligned.apk
& "$bt\apksigner.bat" sign --ks E:\android-tools\bolo-release.keystore --ks-key-alias bolo --ks-pass file:E:\android-tools\bolo-keystore-password.txt --out ..\..\apk\Bolo-app.apk ..\..\apk\aligned.apk
```

## Build the web wrapper

The project is in `E:\android-tools\bolo-twa` (made by Bubblewrap, `E:\android-tools\twa\gen.mjs`).
`.\gradlew.bat assembleRelease` there, then the same zipalign + apksigner steps.

## Install on a phone

Send the APK to the phone (WhatsApp to yourself, USB, or Drive), open it, and allow
"Install unknown apps" for that app when Android asks. The first time you tap the mic,
allow the microphone.

For offline voice in the Bolo app: Phone Settings → Google → Voice / Speech → Offline speech
recognition → download Hindi (and Marathi, English India).
