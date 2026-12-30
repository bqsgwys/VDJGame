#pragma once

#include "core/Config.h"

#include <functional>
#include <optional>
#include <thread>

namespace vdj {
struct SettingsState {
    Config current;
    bool busy = false;
    DWORD pid = 0;
    unsigned revision = 0;
    std::wstring message;
};

class SettingsDialog {
public:
    using Read = std::function<SettingsState()>;
    using Apply = std::function<void(std::optional<Config>)>;
    SettingsDialog(Read read, Apply apply, std::function<void()> hidden);
    ~SettingsDialog();
    HWND handle() const noexcept { return hwnd_.load(); }

private:
    void run() noexcept;
    static INT_PTR CALLBACK procedure(HWND hwnd, UINT msg, WPARAM wParam, LPARAM lParam) noexcept;
    void display(const Config& c);
    std::optional<Config> collect();
    void refresh(bool force = false);
    void status(const std::wstring& message);

    Read read_;
    Apply apply_;
    std::function<void()> hidden_;
    std::atomic<HWND> hwnd_{nullptr};
    unsigned revision_ = 0;
    StopEvent stop_, ready_;
    std::thread thread_;
};
} // namespace vdj
