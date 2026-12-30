root = File.realpath(File.join(__dir__, '..'))

Pod::Spec.new do |s|
  s.name           = 'ExpoBergamotTranslator'
  s.version        = '0.1.0'
  s.summary        = "On-device translation with Mozilla's Bergamot engine"
  s.description    = "On-device translation with Mozilla's Bergamot engine"
  s.author         = ''
  s.homepage       = 'https://github.com/bluesky-social/social-app'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = '**/*.{h,mm,swift}'

  # The engine itself has too many sources with flags of their own to be a pod
  # target. CMake builds it, as on Android, and the app links the result.
  s.script_phase = {
    :name => 'Build Bergamot',
    :script => 'bash "$PODS_TARGET_SRCROOT/build-engine.sh"',
    :execution_position => :before_compile,
    :input_files => [
      '${PODS_TARGET_SRCROOT}/build-engine.sh',
      '${PODS_TARGET_SRCROOT}/exported-symbols.txt',
      '${PODS_TARGET_SRCROOT}/../cpp/CMakeLists.txt',
      '${PODS_TARGET_SRCROOT}/../cpp/engine.cpp',
      '${PODS_TARGET_SRCROOT}/../cpp/engine.h',
      '${PODS_TARGET_SRCROOT}/../cpp/sources.cmake',
      '${PODS_TARGET_SRCROOT}/../cpp/ssplit/ssplit.h',
    ],
    :output_files => [
      '${PODS_TARGET_SRCROOT}/../build/ios/${PLATFORM_NAME}/libbergamot_engine.a',
    ],
  }

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule',
    'CLANG_CXX_LANGUAGE_STANDARD' => 'c++17',
    'HEADER_SEARCH_PATHS' => "$(inherited) \"#{root}/cpp\"",
    # The script downloads the engine's sources.
    'ENABLE_USER_SCRIPT_SANDBOXING' => 'NO',
  }
  s.user_target_xcconfig = {
    'LIBRARY_SEARCH_PATHS' => "$(inherited) \"#{root}/build/ios/$(PLATFORM_NAME)\"",
    'OTHER_LDFLAGS' => '$(inherited) -lbergamot_engine',
  }
  s.libraries = 'c++', 'iconv'
end
