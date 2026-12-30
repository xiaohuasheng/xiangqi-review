#!/bin/bash
# 在项目根目录构建 ARM64 安装包，不打包个人对局或扫码信息。
set -euo pipefail
cd "$(dirname "$0")/.."
version=$(sed -n 's/.*android:versionName="\([0-9.]*\)".*/\1/p' android/AndroidManifest.xml)
test -n "$version"
root=$PWD
out=$root/build/android
sdk=${ANDROID_HOME:-$out/sdk}
tools=${BUILD_TOOLS:-$sdk/build-tools/35.0.1}
jar=${ANDROID_JAR:-$sdk/platforms/android-35/android.jar}
ndk=${ANDROID_NDK_HOME:-$sdk/android-ndk-r27d}
if [[ ! -e $jar ]];then jar="$sdk/android-35/android.jar";fi
if [[ ! -d $tools ]];then tools="$sdk/android-15";fi
native=${PIKAFISH_NATIVE:-$root/../xiangqi-fupan/ios/PikafishKit/Native}
assets=${REVIEW_ASSETS:-$root/../xiangqi-fupan/assets}
if [[ -d "$root/native/src" ]];then native="$root/native";assets="$root/assets";fi
package="$out/package"
apk="$root/dist/棋局复盘-$version-Android-arm64.apk"
keydir="${REVIEW_KEYS:-$HOME/.config/xiangqi-review/android}"
mkdir -p "$out" dist
if [[ ! -s "$keydir/review.p12" && -e "$root/dist/棋局复盘-1.1-Android-arm64.apk" ]]; then
 echo "缺少上版签名文件，无法生成覆盖更新包" >&2
 exit 1
fi
rm -rf "$package"
mkdir -p "$package"/{classes,assets/web,res/drawable-nodpi,lib/arm64-v8a}
if [[ -n ${REVIEW_LIB:-} ]];then
 cp "$REVIEW_LIB" "$package/lib/arm64-v8a/libreview.so"
else
 (
 cd "$native"
 cxx="$ndk/toolchains/llvm/prebuilt/darwin-x86_64/bin/aarch64-linux-android28-clang++"
 sources=()
 for file in src/*.cpp src/nnue/*.cpp src/nnue/features/*.cpp src/external/common/*.cpp src/external/decompress/*.cpp;do
  [[ "$file" == src/main.cpp ]] || sources+=("$file")
 done
 "$cxx" -std=c++17 -shared -static-libstdc++ -Wl,-soname,libreview.so,-z,max-page-size=16384,-z,now,-z,relro,--no-undefined -s -O3 -DNDEBUG -DIS_64BIT -DUSE_POPCNT -DUSE_NEON=8 -DZSTD_DISABLE_ASM -fPIC -I. "${sources[@]}" "$root/android/ReviewNative.cpp" -o "$package/lib/arm64-v8a/libreview.so"
 )
fi
cp "$assets"/{LICENSE-xiangqi.txt,pikafish.nnue} recent.js android/sample.json "$package/assets/"
cp -R "$assets/licenses" "$package/assets/"
cp ios-probe/web/{board.js,mobile.js,style.css} android/bridge.js "$assets/rules.js" "$package/assets/web/"
sed '/<script src="mobile.js"/i\
    <script src="bridge.js"></script>
' ios-probe/web/index.html > "$package/assets/web/index.html"
cp android/icon.png "$package/res/drawable-nodpi/icon.png"
zxing="$root/android/zxing-core-3.5.3.jar"
cp android/ZXing-LICENSE.txt "$package/assets/licenses/"
javac -encoding UTF-8 --release 8 -Xlint:-options -classpath "$jar:$zxing" -d "$package/classes" android/Review.java android/LoginImage.java android/Updates.java
cd "$package"
"$tools/d8" --release --min-api 28 --lib "$jar" --output . "$zxing" classes/com/xhs/xiangqireview/*.class
"$tools/aapt2" compile --dir res -o res.zip
"$tools/aapt2" link -I "$jar" --manifest "$root/android/AndroidManifest.xml" -A assets -0 nnue -o app.zip res.zip
zip -q app.zip classes.dex lib/arm64-v8a/libreview.so
"$tools/zipalign" -P 16 -f 4 app.zip aligned.apk
if [[ ! -e "$keydir" ]];then
 (
 umask 077
 mkdir -p "$keydir"
 openssl rand -hex 32 > "$keydir/pass"
 keytool -genkeypair -keystore "$keydir/review.p12" -alias review -keyalg RSA -keysize 3072 -validity 18263 -dname "CN=Xiangqi Review" -storetype PKCS12 -storepass:file "$keydir/pass"
 )
fi
"$tools/apksigner" sign --ks "$keydir/review.p12" --ks-pass "file:$keydir/pass" --v4-signing-enabled false --out "$apk" aligned.apk
"$tools/apksigner" verify --verbose --print-certs "$apk"
"$tools/zipalign" -c -P 16 4 "$apk"
"$tools/aapt2" dump badging "$apk" | grep -E "^(package|minSdkVersion|targetSdkVersion|native-code|uses-permission):"
shasum -a 256 "$apk"
