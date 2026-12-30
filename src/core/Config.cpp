#include "Config.h"

#include <algorithm>
#include <charconv>
#include <fstream>
#include <sstream>

namespace vdj {
namespace {
std::string trim(std::string s) {
    const auto first = s.find_first_not_of(" \t\r");
    if (first == std::string::npos) return {};
    return s.substr(first, s.find_last_not_of(" \t\r") - first + 1);
}

std::string lower(std::string s) {
    for (auto& c : s) if (c >= 'A' && c <= 'Z') c = static_cast<char>(c - 'A' + 'a');
    return s;
}

fs::path resolve(const fs::path& base, const fs::path& path) {
    const DWORD size = ExpandEnvironmentStringsW(path.c_str(), nullptr, 0);
    if (!size) winError("ExpandEnvironmentStringsW");
    std::wstring expanded(size, 0);
    const DWORD used = ExpandEnvironmentStringsW(path.c_str(), expanded.data(), size);
    if (!used || used > size) winError("ExpandEnvironmentStringsW");
    expanded.resize(used - 1);
    return (base / expanded).lexically_normal();
}

bool assign(Config& c, const std::string& key, const std::string& value) {
    const auto flag = [&](bool& field) {
        if (value != "0" && value != "1") return false;
        field = value == "1";
        return true;
    };
    const auto number = [&](auto& field, unsigned lo, unsigned hi) {
        unsigned n = 0;
        const auto end = value.data() + value.size();
        const auto [p, ec] = std::from_chars(value.data(), end, n);
        if (ec != std::errc{} || p != end || n < lo || n > hi) return false;
        field = static_cast<std::remove_reference_t<decltype(field)>>(n);
        return true;
    };
    const auto path = [&](fs::path& field) {
        if (value.empty() || value.find('"') != std::string::npos) return false;
        const fs::path candidate(wide(value));
        if (candidate.has_root_path() && !candidate.is_absolute()) return false;
        field = candidate;
        return true;
    };
    auto& b = c.backend;
    auto& s = c.bridge;
    if (key == "backend.enabled") return flag(b.enabled);
    if (key == "backend.exe_path") return path(b.exePath);
    if (key == "backend.args") { b.args = wide(value); return true; }
    if (key == "backend.workdir") return path(b.workdir);
    if (key == "backend.hide_window") return flag(b.hideWindow);
    if (key == "backend.auto_restart") return flag(b.autoRestart);
    if (key == "backend.shutdown_grace_ms") return number(b.shutdownGraceMs, 0, 30000);
    if (key == "bridge.deck_target") {
        if (value != "master" && value != "1" && value != "2") return false;
        s.deck = value;
        return true;
    }
    if (key == "bridge.poll_interval_ms") return number(s.pollIntervalMs, 10, 60000);
    if (key == "bridge.heartbeat_ms") return number(s.heartbeatMs, 10, 600000);
    if (key == "bridge.udp_push_host") return value == "127.0.0.1";
    if (key == "bridge.udp_push_port") return number(s.pushPort, 1, 65535);
    if (key == "bridge.enable_reverse_cmd") return flag(s.reverse);
    if (key == "bridge.udp_cmd_port") return number(s.cmdPort, 1, 65535);
    if (key == "bridge.spout_autostart") return flag(s.autoSpout);
    if (key == "logging.enabled") return flag(c.logging.enabled);
    if (key == "logging.log_dir") return path(c.logging.directory);
    return false;
}
} // namespace

bool Config::set(const std::string& key, const std::string& value) {
    if (!validUtf8(value) || value.find_first_of("\r\n\0", 0, 3) != std::string::npos)
        return false;
    return assign(*this, key, trim(value));
}

Config Config::read(const fs::path& dllDirectory) {
    Config c;
    std::ifstream file(dllDirectory / L"VdjGameBridge.ini", std::ios::binary | std::ios::ate);
    if (!file) {
        c.warnings.emplace_back("VdjGameBridge.ini missing or unreadable; using defaults");
    } else if (file.tellg() < 0 || file.tellg() > 65536) {
        c.warnings.emplace_back("Invalid INI size (max 64 KiB); using defaults");
    } else {
        std::string bytes(static_cast<size_t>(file.tellg()), 0);
        file.seekg(0);
        file.read(bytes.data(), static_cast<std::streamsize>(bytes.size()));
        if (bytes.starts_with("\xef\xbb\xbf")) bytes.erase(0, 3);
        if (!file || !validUtf8(bytes) || bytes.find('\0') != std::string::npos) {
            c.warnings.emplace_back("Unreadable or non UTF-8 INI; using defaults");
        } else {
            std::istringstream lines(bytes);
            std::string section, line;
            unsigned lineNo = 0;
            while (std::getline(lines, line)) {
                ++lineNo;
                line = trim(line);
                if (line.empty() || line.front() == ';' || line.front() == '#') continue;
                if (line.front() == '[' && line.back() == ']') {
                    section = lower(trim(line.substr(1, line.size() - 2)));
                    continue;
                }
                const auto eq = line.find('=');
                if (eq == std::string::npos ||
                    !c.set(section + "." + lower(trim(line.substr(0, eq))), line.substr(eq + 1)))
                    c.warnings.push_back("Ignored invalid INI line " + std::to_string(lineNo));
            }
        }
    }
    if (c.bridge.reverse && c.bridge.pushPort == c.bridge.cmdPort) {
        c.warnings.emplace_back("UDP ports overlap; reverse commands disabled");
        c.bridge.reverse = false;
    }
    return c;
}

Config Config::resolved(const fs::path& dllDirectory) const {
    Config c = *this;
    c.backend.exePath = resolve(dllDirectory, c.backend.exePath);
    c.backend.workdir = resolve(dllDirectory, c.backend.workdir);
    c.logging.directory = resolve(dllDirectory, c.logging.directory);
    return c;
}

std::string Config::ini() const {
    std::ostringstream out;
    out.imbue(std::locale::classic());
    out << "[backend]\r\nenabled=" << backend.enabled
        << "\r\nexe_path=" << utf8(backend.exePath.native())
        << "\r\nargs=" << utf8(backend.args)
        << "\r\nworkdir=" << utf8(backend.workdir.native())
        << "\r\nhide_window=" << backend.hideWindow
        << "\r\nauto_restart=" << backend.autoRestart
        << "\r\nshutdown_grace_ms=" << backend.shutdownGraceMs
        << "\r\n\r\n[bridge]\r\ndeck_target=" << bridge.deck
        << "\r\npoll_interval_ms=" << bridge.pollIntervalMs
        << "\r\nheartbeat_ms=" << bridge.heartbeatMs
        << "\r\nudp_push_host=127.0.0.1"
        << "\r\nudp_push_port=" << bridge.pushPort
        << "\r\nenable_reverse_cmd=" << bridge.reverse
        << "\r\nudp_cmd_port=" << bridge.cmdPort
        << "\r\nspout_autostart=" << bridge.autoSpout
        << "\r\n\r\n[logging]\r\nenabled=" << logging.enabled
        << "\r\nlog_dir=" << utf8(logging.directory.native()) << "\r\n";
    return out.str();
}

FileUpdate::FileUpdate(const fs::path& dir, const Config& settings)
    : FileUpdate(dir / L"VdjGameBridge.ini", settings.ini()) {}

FileUpdate::FileUpdate(const fs::path& path, std::string_view bytes) : target_(path) {
    if (bytes.size() > 65536) throw std::length_error("Configuration exceeds 64 KiB");
    const auto suffix = std::to_wstring(GetCurrentProcessId()) + L"-" + std::to_wstring(GetTickCount64());
    const fs::path temp = target_.native() + L".tmp-" + suffix;
    backup_ = target_.native() + L".bak-" + suffix;
    existed_ = fs::exists(target_);
    Handle file(CreateFileW(temp.c_str(), GENERIC_WRITE, 0, nullptr, CREATE_NEW, FILE_ATTRIBUTE_NORMAL, nullptr));
    if (!file) winError("Create configuration");
    DWORD written = 0;
    bool ok = WriteFile(file.get(), bytes.data(), static_cast<DWORD>(bytes.size()), &written, nullptr)
           && written == bytes.size() && FlushFileBuffers(file.get());
    DWORD error = GetLastError();
    file.reset();
    if (ok) {
        ok = existed_ ? ReplaceFileW(target_.c_str(), temp.c_str(), backup_.c_str(), 0, nullptr, nullptr)
                      : MoveFileExW(temp.c_str(), target_.c_str(), MOVEFILE_WRITE_THROUGH);
        error = GetLastError();
    }
    if (!ok) {
        DeleteFileW(temp.c_str());
        if (existed_ && GetFileAttributesW(target_.c_str()) == INVALID_FILE_ATTRIBUTES)
            MoveFileW(backup_.c_str(), target_.c_str());
        winError("Write configuration", error);
    }
}

FileUpdate::~FileUpdate() { rollback(); }

void FileUpdate::commit() noexcept {
    if (std::exchange(pending_, false) && existed_) DeleteFileW(backup_.c_str());
}

bool FileUpdate::rollback() noexcept {
    if (!pending_) return true;
    const bool restored = existed_
        ? MoveFileExW(backup_.c_str(), target_.c_str(), MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH)
        : DeleteFileW(target_.c_str());
    pending_ = !restored;
    return restored;
}
} // namespace vdj
