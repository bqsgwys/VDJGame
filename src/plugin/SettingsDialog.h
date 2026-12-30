#pragma once

#include "ArcadeSettings.h"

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
    using Apply = std::function<void(SettingsChange)>;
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
    void switchPage(bool arcade);
    void clearArcade();
    void save(Config c);

    Read read_;
    Apply apply_;
    std::function<void()> hidden_;
    std::atomic<HWND> hwnd_{nullptr};
    HWND panel_ = nullptr;
    std::optional<ArcadeEdit> draft_;
    bool arcade_ = false;
    unsigned revision_ = 0;
    StopEvent stop_, ready_;
    std::thread thread_;
};
} // namespace vdj
