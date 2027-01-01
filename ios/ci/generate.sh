#!/bin/bash
# ينشئ ios/Masalik.xcodeproj من project.yml
set -e
T=${RUNNER_TEMP:-/tmp}/xcodegen
[ -d $T ] || { curl -fsSL -o $T.zip https://github.com/yonaskolb/XcodeGen/releases/download/2.49.1/xcodegen.zip; unzip -q $T.zip -d $T; }
cd "$(dirname "$0")/.." && $T/xcodegen/bin/xcodegen -q
