#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p build/sdk build/include
sdk=build/sdk/sdk.zip
if [ ! -f "$sdk" ]; then
 curl -fsSL https://virtualdj.com/developers/VirtualDJ8_SDK_20211003.zip -o "$sdk"
fi
echo "77c23717509838f518d3176b088b97e8242ce357c2d78ce851d70386ae9f341e  $sdk" | shasum -a256 -c -
unzip -oq "$sdk" vdjVideo8.h vdjPlugin8.h -d build/sdk
rev=f13dd7e56f01ab324f136d8832c2eb8e3d049880
if [ ! -f build/include/Syphon/SyphonMetalServer.h ]; then
 if [ ! -e build/syphon.zip ]; then curl -fsSL "https://codeload.github.com/Syphon/Syphon-Framework/zip/$rev" -o build/syphon.zip; fi
 unzip -z build/syphon.zip | grep -qx "$rev"
 mkdir -p build/include/Syphon
 unzip -ojq build/syphon.zip '*/SyphonMetalServer.h' '*/SyphonServerBase.h' -d build/include/Syphon
fi
frameworks=/Applications/OBS.app/Contents/Frameworks
test -x "$frameworks/Syphon.framework/Syphon"
bundle(){
 local name="$1" src="$2" dir="dist/mac/$1.bundle/Contents"
 local version=1.0 build=1
 if [ "$name" = VDJSyphon ]; then version=1.1; build=2; fi
 shift 2
 mkdir -p "$dir/MacOS"
 clang++ -std=c++20 -arch arm64 -mmacosx-version-min=12.0 -O2 -fobjc-arc -fvisibility=hidden -bundle -Ibuild/sdk -Ibuild/include -framework Foundation -framework CoreFoundation "$@" "src/mac/$src.mm" -o "$dir/MacOS/$name"
 cat > "$dir/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>$name</string>
<key>CFBundleIdentifier</key><string>local.jisedai.$name</string>
<key>CFBundleName</key><string>$name</string>
<key>CFBundlePackageType</key><string>BNDL</string>
<key>CFBundleShortVersionString</key><string>$version</string>
<key>CFBundleVersion</key><string>$build</string>
</dict></plist>
PLIST
 codesign --force --sign - "$dir/.."
 codesign --verify --strict "$dir/.."
 nm -gU "$dir/MacOS/$name" | grep ' _DllGetClassObject$'
}
bundle VdjGameBridge Bridge
bundle VDJSyphon Sender -framework Metal -F"$frameworks" -framework Syphon -Wl,-rpath,"$frameworks"
clang++ -std=c++20 -Ibuild/sdk tests/mac_output.cpp -framework CoreFoundation -o build/mac_output_test
build/mac_output_test dist/mac/VDJSyphon.bundle/Contents/MacOS/VDJSyphon
