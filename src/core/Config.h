#pragma once

#include "WinUtil.h"

#include <cstdint>
#include <vector>

namespace vdj {
struct BackendConfig {
    bool enabled = true;
    fs::path exePath = LR"(backend\game_server.exe)";
    std::wstring args;
    fs::path workdir = L"backend";
    bool hideWindow = true;
    bool autoRestart = true;
    DWORD shutdownGraceMs = 1500;
};

struct BridgeConfig {
    std::string deck = "master";
    DWORD pollIntervalMs = 200;
    DWORD heartbeatMs = 1000;
    std::string pushHost = "127.0.0.1";
    std::uint16_t pushPort = 19527;
    bool reverse = true;
    std::uint16_t cmdPort = 19528;
};

struct LoggingConfig {
    bool enabled = true;
    fs::path directory = LR"(%LOCALAPPDATA%\VdjGameBridge\logs)";
};

struct Config {
    BackendConfig backend;
    BridgeConfig bridge;
    LoggingConfig logging;
    std::vector<std::string> warnings;

    // Keep relative paths and environment references intact in the editor.
    static Config read(const fs::path& dllDirectory);
    Config resolved(const fs::path& dllDirectory) const;
    static Config load(const fs::path& dir) { return read(dir).resolved(dir); }
    bool set(const std::string& key, const std::string& value);
    std::string ini() const;
};

// Replacing the INI is atomic. Retain the exact prior bytes until startup succeeds.
class IniUpdate {
public:
    IniUpdate(const fs::path& dir, const Config& settings);
    ~IniUpdate();
    IniUpdate(const IniUpdate&) = delete;
    IniUpdate& operator=(const IniUpdate&) = delete;
    void commit() noexcept;
    bool rollback() noexcept;
private:
    fs::path target_, backup_;
    bool existed_ = false;
    bool pending_ = true;
};
} // namespace vdj
