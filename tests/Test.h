#pragma once

#include "core/WinUtil.h"

#include <fstream>
#include <iostream>
#include <stdexcept>

#define CHECK(expr) do { if (!(expr)) throw std::runtime_error( \
    std::string(__FILE__) + ":" + std::to_string(__LINE__) + ": " #expr); } while (false)

namespace test {
using namespace vdj;

struct TempDir {
    fs::path path = fs::current_path() /
        (L"日本語 中文 🎧 " + std::to_wstring(GetCurrentProcessId()) + L"-" + std::to_wstring(GetTickCount64()));
    TempDir() { CHECK(fs::create_directory(path)); }
    ~TempDir() {
        std::error_code ec;
        fs::remove_all(path, ec);
    }
};

inline std::string read(const fs::path& path) {
    std::ifstream input(path, std::ios::binary);
    return std::string(std::istreambuf_iterator<char>(input), {});
}

inline void write(const fs::path& path, std::string_view data) {
    std::ofstream file(path, std::ios::binary);
    file << data;
    file.close();
    CHECK(file.good());
}

template<typename Predicate> void eventually(Predicate predicate, DWORD milliseconds = 5000) {
    const auto end = GetTickCount64() + milliseconds;
    while (!predicate()) {
        CHECK(GetTickCount64() < end);
        Sleep(15);
    }
}
} // namespace test
