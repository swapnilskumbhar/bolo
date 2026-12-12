#!/bin/sh
# Downloads what the Android app needs to hear and speak without internet. None of it is in git.
#   - Vosk small Hindi model (speech to text), Apache 2.0      -> app/src/main/assets/models/vosk-hi
#   - Piper Hindi voice for sherpa-onnx (text to speech)        -> app/src/main/assets/models/piper-hi
#   - sherpa-onnx Android library (runs the voice)              -> app/libs/
# Each download is checked against a fixed SHA-256, so a changed file stops the script.
# Run from native/:  sh scripts/fetch-models.sh   (or: npm run models)
set -eu

HERE=$(cd "$(dirname "$0")/.." && pwd)
APP="$HERE/android/app"
ASSETS="$APP/src/main/assets/models"
CACHE="$HERE/.downloads"
mkdir -p "$CACHE" "$ASSETS" "$APP/libs"

# 1.13.x, not 2.x: sherpa-onnx 2.0 dropped the built-in espeak-ng that Piper voices need to read text.
SHERPA_VER=1.13.8
VOSK_URL=https://alphacephei.com/vosk/models/vosk-model-small-hi-0.22.zip
VOSK_SHA=7c50a10866889f0ac21d912c20537a055a597ed09fc1d3e5bcd798f9f0017e48
# Voice: priyamvada (female). Its training data is CC BY-NC-SA 4.0: fine for testing, check before
# selling the app. Swap here (and VOICE_FILE in BoloVoicePlugin.java) for another sherpa-onnx voice.
VOICE=vits-piper-hi_IN-priyamvada-medium-int8
VOICE_URL=https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/$VOICE.tar.bz2
VOICE_SHA=2997c7bbc211e524af83dfdffe7712942f10bd76c079a526af2e09d1f36a92f2
SHERPA_URL=https://github.com/k2-fsa/sherpa-onnx/releases/download/v$SHERPA_VER/sherpa-onnx-$SHERPA_VER.aar
SHERPA_SHA=633c24321e06b1fe79feafa03ea16cbc0f8a286641e2da3559bac91bdb13bd96

fetch() { # url file sha
  if [ -f "$2" ] && [ "$(shasum -a 256 "$2" | cut -d' ' -f1)" = "$3" ]; then return; fi
  echo "Downloading $(basename "$2")..."
  curl -fL --retry 3 -o "$2.part" "$1"
  got=$(shasum -a 256 "$2.part" | cut -d' ' -f1)
  if [ "$got" != "$3" ]; then echo "Checksum mismatch for $2: $got" >&2; rm -f "$2.part"; exit 1; fi
  mv "$2.part" "$2"
}

fetch "$VOSK_URL" "$CACHE/vosk-hi.zip" "$VOSK_SHA"
fetch "$VOICE_URL" "$CACHE/voice.tar.bz2" "$VOICE_SHA"
fetch "$SHERPA_URL" "$CACHE/sherpa-onnx-$SHERPA_VER.aar" "$SHERPA_SHA"

rm -rf "$CACHE/x" && mkdir -p "$CACHE/x"
unzip -q "$CACHE/vosk-hi.zip" -d "$CACHE/x"
tar xjf "$CACHE/voice.tar.bz2" -C "$CACHE/x"

rm -rf "$ASSETS/vosk-hi" "$ASSETS/piper-hi"
mv "$CACHE/x/vosk-model-small-hi-0.22" "$ASSETS/vosk-hi"
mv "$CACHE/x/$VOICE" "$ASSETS/piper-hi"
rm -rf "$CACHE/x"
rm -f "$APP"/libs/sherpa-onnx-*.aar
cp "$CACHE/sherpa-onnx-$SHERPA_VER.aar" "$APP/libs/"

echo "Done:"
du -sh "$ASSETS/vosk-hi" "$ASSETS/piper-hi" "$APP/libs/sherpa-onnx-$SHERPA_VER.aar"
