cmake_minimum_required(VERSION 3.21)
cmake_policy(SET CMP0091 NEW)
project(VdjGameBridge VERSION 1.0.0 LANGUAGES CXX)

if(NOT WIN32 OR NOT MSVC OR NOT CMAKE_SIZEOF_VOID_P EQUAL 8 OR
   NOT MSVC_CXX_ARCHITECTURE_ID STREQUAL "x64")
    message(FATAL_ERROR "Windows x64 with MSVC is required. Configure Visual Studio with -A x64.")
endif()
set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")
set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED YES)
set(CMAKE_CXX_EXTENSIONS OFF)
add_compile_options("$<$<COMPILE_LANGUAGE:CXX>:/utf-8;/W4;/permissive-;/EHsc;/MP>")
add_compile_definitions(UNICODE _UNICODE NOMINMAX _WIN32_WINNT=0x0A00)

set(VDJ_SDK_DIR "${CMAKE_CURRENT_SOURCE_DIR}/third_party/vdj_sdk")
set(have_sdk OFF)
if(EXISTS "${VDJ_SDK_DIR}/vdjPlugin8.h")
    set(have_sdk ON)
endif()
option(VDJ_BUILD_PLUGIN "Build the VirtualDJ SDK v8 plug-in DLL" ${have_sdk})

add_library(vdj_core STATIC
    src/core/WinUtil.cpp
    src/core/Config.cpp
    src/core/JsonEscape.cpp
    src/core/Protocol.cpp
    src/core/Logger.cpp
    src/core/UdpTransport.cpp
    src/core/ProcessSupervisor.cpp)
target_include_directories(vdj_core PUBLIC src)
target_link_libraries(vdj_core PUBLIC ws2_32)

if(VDJ_BUILD_PLUGIN)
    if(NOT have_sdk)
        message(FATAL_ERROR
            "Official VirtualDJ Plugin SDK v8 missing. Place vdjPlugin8.h in "
            "${VDJ_SDK_DIR}/ (see third_party/vdj_sdk/README.md) or configure "
            "-DVDJ_BUILD_PLUGIN=OFF for SDK-free core and tests.")
    endif()
    enable_language(RC)
    add_library(VdjGameBridge SHARED
        src/plugin/DllExport.cpp src/plugin/VdjGameBridgePlugin.cpp src/plugin/VdjGameBridge.def
        src/plugin/SettingsDialog.cpp src/plugin/ArcadeSettings.cpp src/plugin/Settings.rc)
    target_include_directories(VdjGameBridge SYSTEM PRIVATE "${VDJ_SDK_DIR}")
    target_link_libraries(VdjGameBridge PRIVATE vdj_core runtimeobject)
else()
    message(STATUS "Building core only. For the DLL, install third_party/vdj_sdk/vdjPlugin8.h and set -DVDJ_BUILD_PLUGIN=ON.")
endif()

include(CTest)
if(BUILD_TESTING)
    add_subdirectory(tests)
endif()
