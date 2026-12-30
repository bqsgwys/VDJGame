#include "Logger.h"

#include <cstdio>
#include <fstream>

namespace vdj {
Logger::Logger(const LoggingConfig& config) noexcept {
    if (!config.enabled) return;
    try {
        fs::create_directories(config.directory);
        bridgeFile_ = config.directory / L"bridge.log";
        backendFile_ = config.directory / L"backend.log";
    } catch (...) {
        OutputDebugStringW(L"VdjGameBridge: could not create log directory\n");
    }
}

void Logger::append(const fs::path& path, std::string_view data) {
    std::lock_guard lock(mutex_);
    if (data.size() > maxBytes) data = data.substr(data.size() - maxBytes);
    std::error_code ec;
    const auto size = fs::file_size(path, ec);
    if (ec && ec != std::errc::no_such_file_or_directory) return;
    auto mode = std::ios::app;
    if (!ec && size > maxBytes - data.size()) {
        const fs::path old = path.native() + L".1";
        // Truncate in place if a viewer has locked the previous generation.
        if (!MoveFileExW(path.c_str(), old.c_str(), MOVEFILE_REPLACE_EXISTING)) mode = std::ios::trunc;
    }
    std::ofstream file(path, std::ios::binary | mode);
    file.write(data.data(), static_cast<std::streamsize>(data.size()));
}

void Logger::log(std::string_view message) noexcept {
    if (bridgeFile_.empty()) return;
    try {
        SYSTEMTIME now;
        GetLocalTime(&now);
        char prefix[48];
        std::snprintf(prefix, sizeof(prefix), "%04u-%02u-%02u %02u:%02u:%02u.%03u ",
                      now.wYear, now.wMonth, now.wDay, now.wHour,
                      now.wMinute, now.wSecond, now.wMilliseconds);
        append(bridgeFile_, prefix + std::string(message) + "\r\n");
    } catch (...) {
        OutputDebugStringW(L"VdjGameBridge: log write failed\n");
    }
}

void Logger::backend(std::string_view data) noexcept {
    if (backendFile_.empty()) return;
    try {
        append(backendFile_, data);
    } catch (...) {
        OutputDebugStringW(L"VdjGameBridge: backend log write failed\n");
    }
}
} // namespace vdj
