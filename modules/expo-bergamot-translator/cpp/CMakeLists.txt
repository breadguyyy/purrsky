# Builds `bergamot_engine`, a static library of engine.h over Mozilla's Bergamot
# translator and its Marian fork. Android links it into a shared library with the
# JNI glue; on iOS, ../ios/build-engine.sh merges it with everything under it.
cmake_minimum_required(VERSION 3.22)

# Several of the dependencies ask for a CMake older than version 4 supports.
set(CMAKE_POLICY_VERSION_MINIMUM 3.5)

project(expo_bergamot_translator C CXX)

include(sources.cmake)

# As React Native does.
find_program(CCACHE ccache)
if(CCACHE)
  set(CMAKE_C_COMPILER_LAUNCHER "${CCACHE}")
  set(CMAKE_CXX_COMPILER_LAUNCHER "${CCACHE}")
endif()

if(CMAKE_OSX_ARCHITECTURES)
  set(ARCHITECTURE "${CMAKE_OSX_ARCHITECTURES}")
else()
  set(ARCHITECTURE "${CMAKE_SYSTEM_PROCESSOR}")
endif()
if(ARCHITECTURE MATCHES "^(arm64|aarch64)$")
  set(BUILD_ARCH armv8-a CACHE STRING "" FORCE)
elseif(ARCHITECTURE STREQUAL "x86_64")
  set(BUILD_ARCH x86-64 CACHE STRING "" FORCE)
  # Marian's copy of faiss uses SSE types without including them.
  add_compile_options("$<$<COMPILE_LANGUAGE:CXX>:SHELL:-include immintrin.h>")
else()
  message(FATAL_ERROR "Marian does not support ${ARCHITECTURE}")
endif()

# Marian replaces CMAKE_CXX_FLAGS, so ours are directory options.
add_compile_options(-ffunction-sections -fdata-sections)
set(CMAKE_POSITION_INDEPENDENT_CODE ON)
set(CMAKE_MACOSX_BUNDLE OFF)

foreach(option
    GIT_SUBMODULE BUILD_SHARED_LIBS COMPILE_CUDA COMPILE_TESTS COMPILE_SERVER
    COMPILE_EXAMPLES USE_MKL USE_MPI USE_NCCL USE_FBGEMM USE_DOXYGEN USE_CCACHE
    USE_APPLE_ACCELERATE SPM_ENABLE_SHARED SPM_ENABLE_TCMALLOC)
  set(${option} OFF CACHE BOOL "" FORCE)
endforeach()
# With ruy for the few floating point products on every platform, iOS runs the
# same code as Android.
foreach(option
    COMPILE_LIBRARY_ONLY USE_STATIC_LIBS USE_SENTENCEPIECE USE_RUY USE_RUY_SGEMM)
  set(${option} ON CACHE BOOL "" FORCE)
endforeach()

add_library(ssplit INTERFACE)
target_include_directories(ssplit INTERFACE ssplit)

# The short name is for the sake of Windows, see sources.cmake.
add_subdirectory("${BERGAMOT_SOURCE_DIR}/inference" b EXCLUDE_FROM_ALL)

# Marian generates this from every CMake cache value, for a command line flag.
file(WRITE "${CMAKE_BINARY_DIR}/b/m/src/common/build_info.cpp" "
#include \"common/build_info.h\"
std::string marian::cmakeBuildOptions() { return \"\"; }
std::string marian::cmakeBuildOptionsAdvanced() { return \"\"; }
")

# Marian sets its defines (the instruction set, the matrix library) for its own
# directory only, but its headers read them wherever they are included.
set(MARIAN_DIR "${BERGAMOT_SOURCE_DIR}/inference/marian-fork")
get_directory_property(MARIAN_DEFINITIONS DIRECTORY "${MARIAN_DIR}" COMPILE_DEFINITIONS)
get_directory_property(MARIAN_CXX_FLAGS DIRECTORY "${MARIAN_DIR}" DEFINITION CMAKE_CXX_FLAGS)
separate_arguments(MARIAN_CXX_FLAGS UNIX_COMMAND "${MARIAN_CXX_FLAGS}")
foreach(flag IN LISTS MARIAN_CXX_FLAGS)
  if(flag MATCHES "^-D(.+)$")
    list(APPEND MARIAN_DEFINITIONS "${CMAKE_MATCH_1}")
  elseif(flag MATCHES "^-m")
    target_compile_options(bergamot-translator-source PUBLIC "${flag}")
  endif()
endforeach()
list(REMOVE_DUPLICATES MARIAN_DEFINITIONS)
target_compile_definitions(bergamot-translator-source PUBLIC ${MARIAN_DEFINITIONS})
target_compile_options(bergamot-translator-source PUBLIC
  -flax-vector-conversions -fno-strict-aliasing -Wno-everything)

add_library(bergamot_engine STATIC engine.cpp)
target_compile_features(bergamot_engine PUBLIC cxx_std_17)
target_include_directories(bergamot_engine PUBLIC .)
target_link_libraries(bergamot_engine PRIVATE bergamot-translator-source)

if(ANDROID)
  add_library(expobergamot SHARED ../android/src/main/cpp/jni.cpp)
  set_target_properties(expobergamot PROPERTIES CXX_VISIBILITY_PRESET hidden)
  target_link_libraries(expobergamot PRIVATE bergamot_engine)
  target_link_options(expobergamot PRIVATE
    -Wl,--gc-sections
    -Wl,--exclude-libs,ALL
    -Wl,-z,max-page-size=16384)
endif()
