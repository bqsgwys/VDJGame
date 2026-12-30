#pragma once

#include "core/Config.h"
#include <optional>

namespace vdj {
// The JSON stays local to the settings dialog and its pending disk transaction.
// Only the explicitly selected fields are edited. No HTTP endpoint exposes it.
struct ArcadeEdit {
    fs::path path;
    std::string original, updated;

    static ArcadeEdit load(const Config& c, HWND panel);
    static std::wstring importScene(HWND panel);
    static void updateLocalControls(HWND panel);
    void collect(const Config& c, HWND panel);
    bool unchanged() const;
};

struct SettingsChange {
    std::optional<Config> plugin;
    std::optional<ArcadeEdit> arcade;
};
} // namespace vdj
