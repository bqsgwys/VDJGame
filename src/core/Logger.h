#pragma once

#include "Config.h"

#include <mutex>

namespace vdj {
class Logger {
public:
    explicit Logger(const LoggingConfig& config) noexcept;
    void log(std::string_view message) noexcept;
    void backend(std::string_view data) noexcept;
    static constexpr unsigned maxBytes = 1024 * 1024;

private:
    void append(const fs::path& path, std::string_view data);
    std::mutex mutex_;
    fs::path bridgeFile_, backendFile_;
};
} // namespace vdj
