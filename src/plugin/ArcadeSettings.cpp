#include "ArcadeSettings.h"
#include "SettingsIds.h"

#include <winrt/Windows.Foundation.Collections.h>
#include <winrt/Windows.Data.Json.h>
#include <fstream>
#include <algorithm>
#include <cwctype>
#include <set>

namespace vdj {
namespace {
using winrt::Windows::Data::Json::JsonObject;
using winrt::Windows::Data::Json::JsonValue;

std::string readConfig(const fs::path& path, std::uintmax_t limit = 65536) {
    const DWORD attr = GetFileAttributesW(path.c_str());
    if (attr == INVALID_FILE_ATTRIBUTES || (attr & (FILE_ATTRIBUTE_REPARSE_POINT | FILE_ATTRIBUTE_DIRECTORY))
        || fs::file_size(path) > limit) throw std::runtime_error("Invalid backend config");
    std::ifstream file(path, std::ios::binary);
    std::string bytes(std::istreambuf_iterator<char>(file), {});
    if (bytes.empty() || file.bad()) throw std::runtime_error("Cannot read backend config");
    return bytes;
}

JsonObject parse(std::string_view s) {
    if (s.starts_with("\xef\xbb\xbf")) s.remove_prefix(3);
    return JsonObject::Parse(wide(s));
}

struct TextField {
    int control;
    const wchar_t* group;
    const wchar_t* key;
    const wchar_t* fallback;
};
constexpr TextField fields[] = {
    {IDC_HTTP_LISTEN, L"http", L"listen", L"0.0.0.0:8080"},
    {IDC_ADMIN_PIN, L"http", L"admin_pin", L""},
    {IDC_P1_KEY, L"http", L"p1_key", L""},
    {IDC_P2_KEY, L"http", L"p2_key", L""},
    {IDC_OBS_URL, L"obs", L"url", L"ws://127.0.0.1:4455"},
    {IDC_OBS_PASSWORD, L"obs", L"password", L""},
    {IDC_OBS_SCENE, L"obs", L"scene_name", L"Main"},
    {IDC_OBS_SOURCE, L"obs", L"source_name", L"VDJ_Spout"},
    {IDC_OBS_SCREEN, L"obs", L"screen_source_name", L"Game_Screen"},
    {IDC_OBS_FILTER, L"obs", L"filter_name", L"GameBlur"}
};
JsonObject group(const JsonObject& root, const wchar_t* key) {
    if (root.HasKey(key)) return root.GetNamedObject(key);
    JsonObject child;
    root.SetNamedValue(key, child);
    return child;
}
std::wstring value(HWND panel, int id) {
    HWND field = GetDlgItem(panel, id);
    std::wstring text(static_cast<size_t>(GetWindowTextLengthW(field)) + 1, 0);
    text.resize(GetWindowTextW(field, text.data(), static_cast<int>(text.size())));
    return text;
}
} // namespace

ArcadeEdit ArcadeEdit::load(const Config& c, HWND panel) {
    ArcadeEdit edit;
    edit.path = c.resolved(moduleDirectory()).backend.exePath.parent_path() / L"config.json";
    edit.original = readConfig(edit.path);
    const auto root = parse(edit.original);
    if (!panel) {
        if (!root.HasKey(L"vdj") || !root.HasKey(L"obs")) throw std::runtime_error("Not Arcade");
        return edit;
    }
    for (const auto& field : fields) {
        const auto s = group(root, field.group).GetNamedString(field.key, field.fallback);
        if (s.size() > 8192 || !SetDlgItemTextW(panel, field.control, s.c_str()))
            throw std::runtime_error("Invalid configuration field");
    }
    const auto obs = group(root, L"obs");
    const auto room = group(root, L"room");
    const bool automatic = obs.GetNamedBoolean(L"use_local_config", true)
        && value(panel, IDC_OBS_URL) == L"ws://127.0.0.1:4455" && value(panel, IDC_OBS_PASSWORD).empty();
    CheckDlgButton(panel, IDC_LOCAL_OBS, automatic);
    updateLocalControls(panel);
    CheckDlgButton(panel, IDC_OBS_ENABLE, obs.GetNamedBoolean(L"enabled", true));
    CheckDlgButton(panel, IDC_OBS_AUTO, obs.GetNamedBoolean(L"auto_refresh_screen", true));
    CheckDlgButton(panel, IDC_START_PHONE, room.GetNamedBoolean(L"allow_player_start", true));
    SetDlgItemInt(panel, IDC_OFFLINE, static_cast<UINT>(room.GetNamedNumber(L"offline_timeout_ms", 5000)), FALSE);
    SetDlgItemInt(panel, IDC_RESULT, static_cast<UINT>(room.GetNamedNumber(L"result_auto_standby_ms", 8000)), FALSE);
    return edit;
}

void ArcadeEdit::collect(const Config& c, HWND panel) {
    if (path != c.resolved(moduleDirectory()).backend.exePath.parent_path() / L"config.json")
        throw std::runtime_error("Backend path changed");
    const auto root = parse(original);
    if (panel) {
        auto flag = [&](int id) { return JsonValue::CreateBooleanValue(IsDlgButtonChecked(panel, id) == BST_CHECKED); };
        auto timing = [&](int id) {
            BOOL valid = FALSE;
            const auto n = GetDlgItemInt(panel, id, &valid, FALSE);
            if (!valid || n < 100) throw std::runtime_error("Invalid timing");
            return JsonValue::CreateNumberValue(n);
        };
        for (const auto& field : fields) {
            auto text = value(panel, field.control);
            if (field.control == IDC_HTTP_LISTEN && text.find(L':') == std::wstring::npos)
                throw std::runtime_error("Invalid listen address");
            group(root, field.group).SetNamedValue(field.key, JsonValue::CreateStringValue(text));
        }
        auto obs = group(root, L"obs");
        const bool local = IsDlgButtonChecked(panel, IDC_LOCAL_OBS) == BST_CHECKED;
        obs.SetNamedValue(L"use_local_config", JsonValue::CreateBooleanValue(local));
        if (local) {
            obs.SetNamedValue(L"url", JsonValue::CreateStringValue(L"ws://127.0.0.1:4455"));
            obs.SetNamedValue(L"password", JsonValue::CreateStringValue(L""));
        }
        obs.SetNamedValue(L"enabled", flag(IDC_OBS_ENABLE));
        obs.SetNamedValue(L"auto_refresh_screen", flag(IDC_OBS_AUTO));
        auto room = group(root, L"room");
        room.SetNamedValue(L"allow_player_start", flag(IDC_START_PHONE));
        room.SetNamedValue(L"offline_timeout_ms", timing(IDC_OFFLINE));
        room.SetNamedValue(L"result_auto_standby_ms", timing(IDC_RESULT));
    }
    auto vdj = group(root, L"vdj");
    auto address = [](UINT port) { return JsonValue::CreateStringValue(L"127.0.0.1:" + std::to_wstring(port)); };
    vdj.SetNamedValue(L"udp_listen", address(c.bridge.pushPort));
    vdj.SetNamedValue(L"udp_cmd_target", address(c.bridge.cmdPort));
    updated = utf8(root.Stringify()) + "\r\n";
}

bool ArcadeEdit::unchanged() const { return readConfig(path) == original; }

void ArcadeEdit::updateLocalControls(HWND panel) {
    const BOOL manual = IsDlgButtonChecked(panel, IDC_LOCAL_OBS) != BST_CHECKED;
    EnableWindow(GetDlgItem(panel, IDC_OBS_URL), manual);
    EnableWindow(GetDlgItem(panel, IDC_OBS_PASSWORD), manual);
}

std::wstring ArcadeEdit::importScene(HWND panel) {
    // Read only saved collection metadata. Authentication stays in the Go
    // connection path and never passes through this dialog.
    wchar_t appData[32768]{};
    const auto n = GetEnvironmentVariableW(L"APPDATA", appData, 32768);
    if (!n || n >= 32768) throw std::runtime_error("AppData unavailable");
    const auto root = fs::path(appData) / L"obs-studio";
    const auto scenes = root / L"basic" / L"scenes";
    fs::path sceneFile;
    for (const auto ini : {L"user.ini", L"global.ini"}) {
        if (!fs::is_regular_file(root / ini)) continue;
        std::ifstream input(root / ini, std::ios::binary);
        std::string line;
        bool basic = false;
        while (std::getline(input, line)) {
            if (line.starts_with("\xef\xbb\xbf")) line.erase(0, 3);
            if (!line.empty() && line.back() == '\r') line.pop_back();
            if (line.starts_with("[")) basic = line == "[Basic]";
            if (basic && line.starts_with("SceneCollectionFile=")) {
                const auto stem = wide(line.substr(line.find('=') + 1));
                if (!stem.empty() && stem.find_first_of(L"/\\:") == std::wstring::npos && stem != L".." && stem != L".")
                    sceneFile = scenes / (stem + L".json");
                break;
            }
        }
        if (!sceneFile.empty()) break;
    }
    if (sceneFile.empty()) {
        for (const auto& file : fs::directory_iterator(scenes)) {
            if (!file.is_regular_file() || file.path().extension() != L".json") continue;
            if (!sceneFile.empty()) return L"有多个场景集合，请手动填写名称。";
            sceneFile = file.path();
        }
    }
    const auto collection = parse(readConfig(sceneFile, 16 * 1024 * 1024));
    auto scene = collection.GetNamedString(L"current_program_scene", L"");
    if (scene.empty()) scene = collection.GetNamedString(L"current_scene", L"");
    if (scene.empty()) return L"未找到已保存的节目场景，请手动填写。";
    const auto sources = collection.GetNamedArray(L"sources");
    std::set<std::wstring> names, browsers, spouts, filters;
    auto lower = [](const winrt::hstring& s) {
        std::wstring result(s.c_str());
        std::transform(result.begin(), result.end(), result.begin(), [](wchar_t c) { return static_cast<wchar_t>(std::towlower(c)); });
        return result;
    };
    for (const auto& v : sources) {
        const auto s = v.GetObject();
        if (s.GetNamedString(L"name", L"") != scene || s.GetNamedString(L"id", L"") != L"scene") continue;
        for (const auto& item : s.GetNamedObject(L"settings").GetNamedArray(L"items"))
            names.emplace(item.GetObject().GetNamedString(L"name", L"").c_str());
    }
    if (names.empty()) return L"当前场景中没有可识别的来源，请手动填写。";
    for (const auto& v : sources) {
        const auto s = v.GetObject();
        const std::wstring name(s.GetNamedString(L"name", L"").c_str());
        if (!names.contains(name)) continue;
        const auto kind = lower(s.GetNamedString(L"id", L""));
        if (kind == L"browser_source") {
            auto url = lower(group(s, L"settings").GetNamedString(L"url", L""));
            if (const auto pos = url.find_first_of(L"?#"); pos != std::wstring::npos) url.resize(pos);
            if (url.ends_with(L"/screen")) browsers.insert(name);
        }
        if (kind.find(L"spout") == std::wstring::npos) continue;
        spouts.insert(name);
        if (!s.HasKey(L"filters")) continue;
        for (const auto& filter : s.GetNamedArray(L"filters")) {
            const auto data = filter.GetObject();
            const auto title = data.GetNamedString(L"name", L"");
            if (lower(data.GetNamedString(L"id", L"")).find(L"blur") != std::wstring::npos
                || lower(title).find(L"blur") != std::wstring::npos || lower(title).find(L"模糊") != std::wstring::npos)
                filters.emplace(title.c_str());
        }
    }
    SetDlgItemTextW(panel, IDC_OBS_SCENE, scene.c_str());
    if (browsers.size() == 1) SetDlgItemTextW(panel, IDC_OBS_SCREEN, browsers.begin()->c_str());
    if (spouts.size() == 1) {
        SetDlgItemTextW(panel, IDC_OBS_SOURCE, spouts.begin()->c_str());
        if (filters.size() == 1) SetDlgItemTextW(panel, IDC_OBS_FILTER, filters.begin()->c_str());
    }
    return browsers.size() == 1 && spouts.size() == 1 ? L"已读取场景和来源。请核对后保存。"
        : L"已读取场景。未识别或重名的来源保留原值，请核对。";
}
} // namespace vdj
