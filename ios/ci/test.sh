#!/bin/bash
# يبني نسخة المحاكي ونسخة الجهاز (بلا توقيع)، ثم يشغّل selftest.js ويلتقط الشاشة.
mkdir -p out; exec > >(tee out/log.txt) 2>&1
ID=io.github.timai75.masalikalbar; xcodebuild -version
bash ios/ci/generate.sh || exit 1
b() { xcodebuild -project ios/Masalik.xcodeproj -scheme Masalik -derivedDataPath dd CODE_SIGNING_ALLOWED=NO -quiet "$@" 2>&1 | grep -E "error|warning: [^U]|BUILD" | sort -u | head -40; return ${PIPESTATUS[0]}; }
b -configuration Debug -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' build || { echo BUILD_FAILED; exit 1; }
b -configuration Release -sdk iphoneos -destination 'generic/platform=iOS' build && echo DEVICE_BUILD_OK; du -sh dd/Build/Products/*/Masalik.app
xcrun simctl list devices available | grep iPhone | head; D=$(xcrun simctl list devices available | grep -m1 -oE 'iPhone[^(]*Max \([0-9A-F-]{36}\)' | grep -oE '[0-9A-F-]{36}')
xcrun simctl boot $D; xcrun simctl bootstatus $D -b | tail -1
xcrun simctl install $D dd/Build/Products/Debug-iphonesimulator/Masalik.app; xcrun simctl privacy $D grant location $ID
xcrun simctl location $D start --speed=20 --interval=1 24.7000,46.6000 24.9000,46.6000
(while [ ! -f out/stop ]; do n=$(date +%H%M%S); xcrun simctl io $D screenshot --type=jpeg out/$n.jpg >/dev/null 2>&1; sleep 2; done) &
SIMCTL_CHILD_SELFTEST=$PWD/ios/ci/selftest.js xcrun simctl launch $D $ID
F=$(xcrun simctl get_app_container $D $ID data)/Documents/selftest.txt
for i in $(seq 1 70); do sleep 4; [ -f "$F" ] && break; done
echo "--- foreground"; cat "$F"
xcrun simctl launch $D com.apple.mobilesafari; sleep 45; echo "--- background"; tail -1 "$F"
xcrun simctl launch $D $ID; sleep 12; touch out/stop; xcrun simctl io $D screenshot --type=jpeg out/zz-end.jpg
xcrun simctl spawn $D log show --last 5m --predicate 'process == "Masalik" AND eventMessage CONTAINS "MasalikAds"' | tail -4
cd out && rm -f stop && ! grep -q "^FAIL" log.txt
