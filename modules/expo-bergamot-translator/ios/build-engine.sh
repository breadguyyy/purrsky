#!/usr/bin/env bash
# Builds ../cpp into ../build/ios/<platform>/libbergamot_engine.a, everything it
# depends on included. Run by Xcode as a build phase of the pod, which sets the
# variables; see ExpoBergamotTranslator.podspec.
set -euo pipefail

# Xcode exports all of the pod's build settings. Many of them change what CMake
# and the compiler do, and clang refuses to run when it finds the deployment
# targets of several platforms, so start over with only what is needed here.
# The system directories come first to get the compilers that look up the SDK,
# and Homebrew's last because Xcode does not read the shell profile.
if [ -z "${BERGAMOT_CLEAN_ENV:-}" ]; then
  exec env -i \
    BERGAMOT_CLEAN_ENV=1 \
    HOME="$HOME" \
    TMPDIR="${TMPDIR:-/tmp}" \
    PATH="/usr/bin:/bin:/usr/sbin:/sbin:$PATH:/opt/homebrew/bin:/usr/local/bin" \
    ${DEVELOPER_DIR:+DEVELOPER_DIR="$DEVELOPER_DIR"} \
    PLATFORM_NAME="$PLATFORM_NAME" \
    ARCHS="$ARCHS" \
    IPHONEOS_DEPLOYMENT_TARGET="$IPHONEOS_DEPLOYMENT_TARGET" \
    /bin/bash "$0"
fi

if ! command -v cmake > /dev/null; then
  echo "error: CMake is needed to build the translation engine: brew install cmake"
  exit 1
fi

module_dir=$(cd "$(dirname "$0")/.." && pwd -P)
out_dir="$module_dir/build/ios/$PLATFORM_NAME"
mkdir -p "$out_dir"

target_suffix=""
if [ "$PLATFORM_NAME" = iphonesimulator ]; then target_suffix="-simulator"; fi

libraries=()
for arch in $ARCHS; do
  build_dir="$out_dir/$arch"
  # Always optimized: a debug build is too slow to use.
  cmake -S "$module_dir/cpp" -B "$build_dir" -G "Unix Makefiles" \
    -DCMAKE_SYSTEM_NAME=iOS \
    -DCMAKE_SYSTEM_PROCESSOR="$arch" \
    -DCMAKE_OSX_SYSROOT="$PLATFORM_NAME" \
    -DCMAKE_OSX_ARCHITECTURES="$arch" \
    -DCMAKE_OSX_DEPLOYMENT_TARGET="$IPHONEOS_DEPLOYMENT_TARGET" \
    -DCMAKE_TRY_COMPILE_TARGET_TYPE=STATIC_LIBRARY \
    -DCMAKE_BUILD_TYPE=Release
  cmake --build "$build_dir" --target bergamot_engine --parallel "$(sysctl -n hw.ncpu)"

  # Link it all into one object that exports nothing but the engine. The app
  # may contain other copies of the dependencies: ONNX Runtime and ExecuTorch
  # have cpuinfo and protobuf in them too.
  dependencies=()
  while IFS= read -r -d '' library; do
    dependencies+=("$library")
  done < <(find "$build_dir" -name '*.a' \
    ! -name libbergamot_engine.a ! -name prelinked.a -print0)
  xcrun --sdk "$PLATFORM_NAME" clang++ -r -nostdlib \
    -target "$arch-apple-ios$IPHONEOS_DEPLOYMENT_TARGET$target_suffix" \
    -Wl,-exported_symbols_list,"$module_dir/ios/exported-symbols.txt" \
    -Wl,-force_load,"$build_dir/libbergamot_engine.a" \
    "${dependencies[@]}" \
    -o "$build_dir/prelinked.o"
  rm -f "$build_dir/prelinked.a"
  xcrun libtool -static -o "$build_dir/prelinked.a" "$build_dir/prelinked.o"
  libraries+=("$build_dir/prelinked.a")
done

xcrun lipo -create "${libraries[@]}" -output "$out_dir/libbergamot_engine.a"
