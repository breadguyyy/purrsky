# Downloads the engine's sources at pinned commits into
# ../build/sources, applies the edits a phone build needs, and sets
# BERGAMOT_SOURCE_DIR. Shared by every ABI and platform.

# The revision of mozilla/translations that Firefox's engine, and with it the
# web build in public/static/translation, is made from. The others are the
# submodules it records.
set(MARIAN_3RD_PARTY inference/marian-fork/src/3rd_party)
set(SOURCES
  "mozilla/translations 1de4a085d3a7afb625c51a60aabb5ad298e4059f inference"
  "browsermt/sentencepiece ae41b7740d7006596bb9257e83340b2620db9d00 ${MARIAN_3RD_PARTY}/sentencepiece"
  "browsermt/simd_utils d0793d86aea9036a5bc77b9ca7791dff024168ca ${MARIAN_3RD_PARTY}/simd_utils"
  "kpu/intgemm f7401513da71758dacce52fed1c7855549abee59 ${MARIAN_3RD_PARTY}/intgemm"
  "google/ruy 2d950b3bfa7ebfbe7a97ecb44b1cc4da5ac1d6f0 ${MARIAN_3RD_PARTY}/ruy"
  "pytorch/cpuinfo 5916273f79a21551890fd3d56fc5375a78d1598d ${MARIAN_3RD_PARTY}/ruy/third_party/cpuinfo")

get_filename_component(SOURCES_ROOT "${CMAKE_CURRENT_LIST_DIR}/../build" ABSOLUTE)
set(BERGAMOT_SOURCE_DIR "${SOURCES_ROOT}/sources")

function(fetch_source entry)
  string(REPLACE " " ";" entry "${entry}")
  list(GET entry 0 repository)
  list(GET entry 1 commit)
  list(GET entry 2 destination)
  get_filename_component(name "${repository}" NAME)

  message(STATUS "Downloading ${repository} at ${commit}")
  set(archive "${SOURCES_ROOT}/${name}.tar.gz")
  set(url "https://codeload.github.com/${repository}/tar.gz/${commit}")
  foreach(attempt RANGE 1 3)
    file(DOWNLOAD "${url}" "${archive}" STATUS status TLS_VERIFY ON)
    list(GET status 0 code)
    if(code EQUAL 0)
      break()
    endif()
  endforeach()
  if(NOT code EQUAL 0)
    message(FATAL_ERROR "Could not download ${url}: ${status}")
  endif()

  set(unpacked "${SOURCES_ROOT}/unpacked")
  file(REMOVE_RECURSE "${unpacked}")
  set(root "${name}-${commit}")
  # The rest of mozilla/translations is the training pipeline.
  if(destination STREQUAL "inference")
    set(root "${root}/inference")
  endif()
  file(ARCHIVE_EXTRACT INPUT "${archive}" DESTINATION "${unpacked}"
    PATTERNS "${root}/*")
  file(REMOVE_RECURSE "${BERGAMOT_SOURCE_DIR}/${destination}")
  get_filename_component(parent "${BERGAMOT_SOURCE_DIR}/${destination}" DIRECTORY)
  file(MAKE_DIRECTORY "${parent}")
  file(RENAME "${unpacked}/${root}" "${BERGAMOT_SOURCE_DIR}/${destination}")
  file(REMOVE_RECURSE "${unpacked}")
  file(REMOVE "${archive}")
endfunction()

# Replaces text in a source file, and fails when it is not there: after an
# update of the pins, an edit that no longer applies has to be looked at.
function(edit_source path old new)
  set(file "${BERGAMOT_SOURCE_DIR}/${path}")
  file(READ "${file}" content)
  string(FIND "${content}" "${old}" position)
  if(position EQUAL -1)
    message(FATAL_ERROR "Edit does not apply to ${path}: ${old}")
  endif()
  string(REPLACE "${old}" "${new}" content "${content}")
  file(WRITE "${file}" "${content}")
endfunction()

function(edit_sources)
  set(marian inference/marian-fork)

  # Marian updates git submodules while configuring. From here, that would be
  # the submodules of the app's repository.
  edit_source(${marian}/CMakeLists.txt
    "execute_process(COMMAND git submodule update --init --recursive --no-fetch"
    "execute_process(COMMAND \${CMAKE_COMMAND} -E true")
  edit_source(${marian}/src/CMakeLists.txt
    "file(READ \${MARIAN_GIT_DIR} MARIAN_GIT_DIR)" "")
  edit_source(${marian}/src/CMakeLists.txt
    "COMMAND git log -1 --pretty=format:\\#define\\ GIT_REVISION\\ \\\"\\%h\\ \\%ai\\\" > \${CMAKE_CURRENT_SOURCE_DIR}/common/git_revision.h"
    "COMMAND \${CMAKE_COMMAND} -E true")
  edit_source(${marian}/src/CMakeLists.txt
    "DEPENDS \${MARIAN_GIT_DIR}/logs/HEAD" "")
  file(WRITE "${BERGAMOT_SOURCE_DIR}/${marian}/src/common/git_revision.h"
    "#define GIT_REVISION \"\"\n")

  # New compilers bring new warnings.
  edit_source(${marian}/CMakeLists.txt "-Werror;" "")

  # Sentences arrive split (see engine.h), so ../ssplit stands in for
  # ssplit-cpp, which would bring PCRE2 along.
  edit_source(inference/CMakeLists.txt "add_subdirectory(3rd_party)" "")

  # Object files end up more than 260 characters deep on Windows otherwise.
  edit_source(inference/CMakeLists.txt
    "add_subdirectory(marian-fork)" "add_subdirectory(marian-fork m)")

  # Marian takes over SIGSEGV, SIGFPE and std::terminate for the whole process.
  # Android's runtime needs the first for its null checks, and Sentry all three.
  edit_source(${marian}/src/common/logging.cpp
    "  setErrorHandlers();\n  return loggers;" "  return loggers;")

  # Grow the workspace by 1 MB at a time, as the web build does, not by 128.
  edit_source(${marian}/src/tensors/tensor_allocator.h "#if defined(WASM)" "#if 1")

  # Not a constant expression to clang 16 and later.
  edit_source(${MARIAN_3RD_PARTY}/sentencepiece/src/trainer_interface.cc
    "constexpr unicode_script::ScriptType kAnyType"
    "const unicode_script::ScriptType kAnyType")

  # Apple platforms.
  edit_source(${marian}/cmake/TargetArch.cmake
    "elseif(\"\${osx_arch}\" STREQUAL \"ppc64\" AND ppc_support)"
    "elseif(\"\${osx_arch}\" STREQUAL \"arm64\")
                list(APPEND ARCH armv8)
            elseif(\"\${osx_arch}\" STREQUAL \"ppc64\" AND ppc_support)")
  edit_source(${MARIAN_3RD_PARTY}/zlib/zutil.h
    "#if defined(MACOS) || defined(TARGET_OS_MAC)"
    "#if defined(MACOS) && !defined(__APPLE__)")
endfunction()

file(SHA256 "${CMAKE_CURRENT_LIST_FILE}" version)
set(stamp "${SOURCES_ROOT}/sources.stamp")
file(MAKE_DIRECTORY "${SOURCES_ROOT}")
# Gradle configures several ABIs at once.
file(LOCK "${SOURCES_ROOT}/sources.lock" GUARD FILE TIMEOUT 1800)
set(current "")
if(EXISTS "${stamp}")
  file(READ "${stamp}" current)
endif()
if(NOT current STREQUAL version)
  file(REMOVE "${stamp}")
  file(REMOVE_RECURSE "${BERGAMOT_SOURCE_DIR}")
  foreach(entry IN LISTS SOURCES)
    fetch_source("${entry}")
  endforeach()
  edit_sources()
  file(WRITE "${stamp}" "${version}")
endif()
file(LOCK "${SOURCES_ROOT}/sources.lock" RELEASE)
