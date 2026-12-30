#include <vdjPlugin8.h>
#include "Test.h"
#include "core/Config.h"
#include "plugin/SettingsIds.h"
#include "plugin/MasterSender.h"
#include "core/Protocol.h"
#include "core/UdpTransport.h"

#include <cstring>
#include <mutex>

using namespace test;

namespace {
// Only implement callbacks declared by the real SDK. The host loads the DLL by name.
class Host final : public IVdjCallbacks8 {
public:
    std::atomic<int> queries{0};
    std::atomic<bool> playing{true};
    std::atomic<bool> invalid{false};
    std::atomic<bool> effect{false};
    std::atomic<int> effectQueries{0}, activations{0};
    const MasterSender* sender = nullptr;
    std::mutex mutex;
    std::string command;

    HRESULT SendCommand(const char* cmd) override {
        std::lock_guard lock(mutex);
        command = cmd;
        if (sender && command == sender->enable) ++activations;
        return S_OK;
    }
    HRESULT GetInfo(const char* cmd, double* result) override {
        if (sender && std::strcmp(cmd, sender->query) == 0) {
            ++effectQueries;
            *result = effect ? 1 : 0;
        } else if (std::strcmp(cmd, "deck 2 play") == 0) *result = playing ? 1 : 0;
        else if (std::strcmp(cmd, "deck 2 get_position") == 0) *result = 0.342;
        else { invalid = true; return E_INVALIDARG; }
        return S_OK;
    }
    HRESULT GetStringInfo(const char* cmd, void* result, int size) override {
        ++queries;
        if (std::strcmp(cmd,
            "deck 2 get_text '`get_title`|||`get_artist`|||`get_bpm`|||`get_time elapsed`|||"
            "`get_time remain`|||`get_filepath`'") != 0) {
            invalid = true;
            return E_INVALIDARG;
        }
        constexpr char batch[] = R"(歌🎧|||DECO*27|||165.00|||01:02|||01:58|||D:\Music\歌.mp3)";
        if (static_cast<size_t>(size) < sizeof(batch)) return E_FAIL;
        std::memcpy(result, batch, sizeof(batch));
        return S_OK;
    }
    HRESULT DeclareParameter(void*, int, int, const char*, const char*, float) override {
        return E_NOTIMPL;
    }
    HRESULT GetSongBuffer(int, int, short**) override { return E_NOTIMPL; }
};

using Factory = HRESULT (VDJ_API*)(const GUID&, const GUID&, void**);

struct Module {
    HMODULE module;
    Factory factory;
    explicit Module(const fs::path& dll) : module(LoadLibraryW(dll.c_str())) {
        CHECK(module);
        const auto proc = GetProcAddress(module, "DllGetClassObject");
        CHECK(proc);
        std::memcpy(&factory, &proc, sizeof(factory));
    }
    ~Module() { FreeLibrary(module); }
    auto create(Host& host) {
        void* result = nullptr;
        CHECK(factory(CLSID_VdjPlugin8, IID_IVdjPluginBasic8, &result) == S_OK);
        auto deleter = [](IVdjPlugin8* p) { p->Release(); };
        std::unique_ptr<IVdjPlugin8, decltype(deleter)> plugin(static_cast<IVdjPlugin8*>(result), deleter);
        CHECK(plugin);
        plugin->cb = &host;
        TVdjPluginInfo8 info{};
        CHECK(plugin->OnGetPluginInfo(&info) == S_OK);
        CHECK(std::string(info.PluginName) == "VdjGameBridge");
        CHECK(plugin->OnLoad() == S_OK);
        CHECK(plugin->OnLoad() == S_OK);
        return plugin;
    }
};

void testDll(const fs::path& source) {
    TempDir dir;
    const auto dll = dir.path / L"VdjGameBridge.dll";
    fs::copy_file(source, dll);
    UdpTransport push;
    const auto cmdPort = UdpTransport().port();
    const auto ini = dir.path / "VdjGameBridge.ini";
    std::string config = "[backend]\nenabled=0\n[logging]\nenabled=0\n[bridge]\ndeck_target=2\n"
        "poll_interval_ms=30\nheartbeat_ms=500\nudp_push_port=" + std::to_string(push.port()) +
        "\nudp_cmd_port=" + std::to_string(cmdPort) + "\n";
    write(ini, config);
    Module module(dll);
    void* invalid = &module;
    CHECK(module.factory(GUID{}, IID_IVdjPluginBasic8, &invalid) == CLASS_E_CLASSNOTAVAILABLE);
    CHECK(!invalid);
    CHECK(module.factory(CLSID_VdjPlugin8, IID_IVdjPluginBasic8, nullptr) == E_POINTER);

    Host host, duplicate;
    auto plugin = module.create(host);
    auto passive = module.create(duplicate);
    passive.reset();
    CHECK(duplicate.queries == 0);
    auto first = push.receive(2000, 65507);
    CHECK(first && first->find(R"("playing":true,"position":0.342,"title":"歌🎧")") != std::string::npos);
    CHECK(!push.receive(100, 65507));
    host.playing = false;
    auto changed = push.receive(300, 65507);
    CHECK(changed && changed->find(R"("playing":false)") != std::string::npos);
    auto heartbeat = push.receive(900, 65507);
    CHECK(heartbeat && heartbeat->find("track_state") != std::string::npos);
    CHECK(host.queries > 3 && !host.invalid);
    CHECK(push.send(cmdPort, std::string(513, 'x')));
    CHECK(push.send(cmdPort, R"({"bad":"command"})"));
    Sleep(75);
    {
        std::lock_guard lock(host.mutex);
        CHECK(host.command.empty());
    }
    CHECK(push.send(cmdPort, R"({"cmd":"sampler_play 1"})"));
    eventually([&] { std::lock_guard lock(host.mutex); return host.command == "sampler_play 1"; });
    CHECK(push.send(cmdPort, "sampler_stop 1"));
    eventually([&] { std::lock_guard lock(host.mutex); return host.command == "sampler_stop 1"; });
    plugin.reset();
    CHECK(push.receive(1000) == shutdownPacket);
    CHECK(!push.receive(100));
    UdpTransport reclaimed(cmdPort);

    // Reload with commands off and a 60 s poll interval. Release must interrupt the wait.
    write(ini, config + "enable_reverse_cmd=0\npoll_interval_ms=60000\n");
    const int beforeReload = host.queries.load();
    plugin = module.create(host);
    CHECK(push.receive(1500, 65507));
    CHECK(push.receive(1200, 65507)); // Heartbeats must not require a new 60 s query.
    CHECK(host.queries == beforeReload + 1);
    auto before = GetTickCount64();
    plugin.reset();
    CHECK(GetTickCount64() - before < 1000);
    CHECK(push.receive(1000) == shutdownPacket);
}

void testSender(const fs::path& source) {
    TempDir dir;
    const auto folder = dir.path / "AutoStart";
    fs::create_directory(folder);
    fs::create_directory(dir.path / "VideoEffect");
    const auto dll = folder / "VdjGameBridge.dll";
    fs::copy_file(source, dll);
    Config config;
    config.backend.enabled = config.bridge.reverse = config.logging.enabled = false;
    config.bridge.deck = "2";
    config.bridge.autoSpout = true;
    config.bridge.pollIntervalMs = config.bridge.heartbeatMs = 60000;
    UdpTransport push;
    config.bridge.pushPort = push.port();
    write(folder / "VdjGameBridge.ini", config.ini());
    Module module(dll);
    Host host;
    host.sender = &spoutSender;
    {
        auto missing = module.create(host);
        CHECK(push.receive(1500, 65507));
        Sleep(1700);
        CHECK(host.effectQueries == 0 && host.activations == 0);
    }
    write(dir.path / "VideoEffect" / "SpoutSender.dll", "fixture only");
    auto plugin = module.create(host);
    eventually([&]{ return host.activations == 1; });
    host.effect = true;
    eventually([&]{ return host.effectQueries >= 2; });
    host.effect = false;
    Sleep(1200);
    CHECK(host.activations == 1 && !host.invalid);
    plugin.reset();
    CHECK(host.command == "deck master effect_active 'SpoutSender' on");

    IVdjPlugin8 mock;
    mock.cb = &host;
    host.activations = 0;
    auto sender = spoutSender;
    for (int i=0; i<5; ++i) CHECK(sender.step(mock) == MasterSender::State::waiting);
    CHECK(sender.step(mock) == MasterSender::State::unconfirmed);
    CHECK(host.activations == 5 && host.command == "deck master effect_active 'SpoutSender' on");
    host.effect = true;
    sender = spoutSender;
    CHECK(sender.step(mock) == MasterSender::State::active && host.activations == 5 && !host.invalid);
}

void testSettings(const fs::path& source, const fs::path& service) {
    TempDir dir;
    const auto dll = dir.path / L"VdjGameBridge.dll";
    const auto ini = dir.path / L"VdjGameBridge.ini";
    const auto pidFile = dir.path / L"service";
    fs::copy_file(source, dll);
    fs::copy_file(service, dir.path / L"游戏 服务.exe");
    UdpTransport oldPush, occupied;
    Config cfg;
    cfg.backend.enabled = false;
    cfg.backend.exePath = L"游戏 服务.exe";
    cfg.backend.workdir = L".";
    cfg.backend.args = L"--service";
    cfg.bridge.deck = "2";
    cfg.bridge.pushPort = oldPush.port();
    cfg.bridge.cmdPort = UdpTransport().port();
    cfg.bridge.heartbeatMs = 200;
    cfg.logging.directory = L"logs";
    write(ini, cfg.ini());
    Module module(dll);
    Host host;
    auto plugin = module.create(host);
    TVdjPluginInterface8 ui{};
    CHECK(plugin->OnGetUserInterface(&ui) == S_OK);
    CHECK(ui.Type == VDJINTERFACE_DIALOG && IsWindow(ui.hWnd));
    auto content = [&](int id) {
        wchar_t text[256]{};
        GetDlgItemTextW(ui.hWnd, id, text, 256);
        return std::wstring(text);
    };
    auto click = [&](int id) {
        SendDlgItemMessageW(ui.hWnd, id, BM_CLICK, 0, 0);
    };
    auto waitComplete = [&] {
        eventually([&] {
            SendMessageW(ui.hWnd, WM_TIMER, 1, 0);
            return IsWindowEnabled(GetDlgItem(ui.hWnd, IDC_APPLY)) != 0;
        }, 7000);
    };
    CHECK(content(IDC_EXE) == L"游戏 服务.exe");
    // Sending a close while already hidden must not toggle the host GUI back on.
    SendMessageW(ui.hWnd, WM_CLOSE, 0, 0);
    CHECK(!IsWindowVisible(ui.hWnd));
    SetDlgItemInt(ui.hWnd, IDC_POLL, 0, FALSE);
    click(IDC_APPLY);
    CHECK(content(IDC_STATUS).find(L"轮询") != std::wstring::npos);
    CHECK(read(ini) == cfg.ini());
    click(IDC_RESET);
    SetDlgItemInt(ui.hWnd, IDC_CMD, occupied.port(), FALSE);
    click(IDC_APPLY);
    waitComplete();
    CHECK(content(IDC_STATUS).find(L"端口不可用") != std::wstring::npos);
    CHECK(read(ini) == cfg.ini());
    click(IDC_RESET);
    CheckDlgButton(ui.hWnd, IDC_ENABLE, BST_CHECKED);
    SetDlgItemInt(ui.hWnd, IDC_PUSH, occupied.port(), FALSE);
    click(IDC_APPLY);
    waitComplete();
    CHECK(content(IDC_STATUS).find(L"推送端口不可用") != std::wstring::npos);
    CHECK(read(ini) == cfg.ini());
    click(IDC_RESET);
    const auto newPort = UdpTransport().port();
    SetDlgItemInt(ui.hWnd, IDC_PUSH, newPort, FALSE);
    CheckDlgButton(ui.hWnd, IDC_SPOUT, BST_CHECKED);
    CheckDlgButton(ui.hWnd, IDC_ENABLE, BST_CHECKED);
    click(IDC_APPLY);
    waitComplete();
    CHECK(content(IDC_STATUS).find(L"已保存") != std::wstring::npos);
    CHECK(Config::read(dir.path).bridge.pushPort == newPort);
    CHECK(Config::read(dir.path).bridge.autoSpout);
    eventually([&] { return !read(pidFile).empty(); });
    const auto firstPid = read(pidFile);
    const auto saved = read(ini);
    SetDlgItemTextW(ui.hWnd, IDC_ARGS, L"unsaved");
    click(IDC_RESTART);
    waitComplete();
    CHECK(read(ini) == saved);
    eventually([&] { return !read(pidFile).empty() && read(pidFile) != firstPid; });
    const auto secondPid = read(pidFile);
    CHECK(read(dir.path / "stops") == "x");
    click(IDC_RESET);
    SetDlgItemTextW(ui.hWnd, IDC_EXE, L"VdjGameBridge.ini"); // exists, but cannot execute
    click(IDC_APPLY);
    waitComplete();
    CHECK(content(IDC_STATUS).find(L"恢复原配置") != std::wstring::npos);
    CHECK(read(ini) == saved);
    eventually([&] { return !read(pidFile).empty() && read(pidFile) != secondPid; });
    CHECK(read(dir.path / "stops") == "xx");
    CHECK(!host.invalid);
    plugin.reset();
    CHECK(!IsWindow(ui.hWnd));
    CHECK(read(dir.path / "stops") == "xxx");
    UdpTransport reclaimed(newPort);
}

void testArcade(const fs::path& source, const fs::path& service) {
    TempDir dir;
    const auto dll = dir.path / L"VdjGameBridge.dll";
    const auto backend = dir.path / L"backend";
    const auto json = backend / L"config.json";
    const auto ini = dir.path / L"VdjGameBridge.ini";
    const auto fixtures = dir.path / L"obs-studio";
    CHECK(SetEnvironmentVariableW(L"APPDATA", dir.path.c_str()));
    fs::create_directories(fixtures / L"basic/scenes");
    fs::create_directories(fixtures / L"plugin_config/obs-websocket");
    write(fixtures / L"user.ini", "[Basic]\nSceneCollectionFile=测试\n");
    write(fixtures / L"plugin_config/obs-websocket/config.json", R"({"server_password":"fixture-only","server_port":4455})");
    write(fixtures / L"basic/scenes/测试.json", R"({"current_program_scene":"演出","sources":[
        {"name":"演出","id":"scene","settings":{"items":[{"name":"投影"},{"name":"VJ"},{"name":"Other"}]}},
        {"name":"投影","id":"browser_source","settings":{}},
        {"name":"Other","id":"image_source"},
        {"name":"VJ","id":"spout_capture","filters":[{"name":"柔焦","id":"blur_filter"}]},
        {"name":"Unrelated","id":"spout_capture"}]})");
    fs::create_directory(backend);
    fs::copy_file(source, dll);
    fs::copy_file(service, backend / L"game_server.exe");
    Config cfg;
    cfg.bridge.deck = "2";
    cfg.bridge.pushPort = UdpTransport().port();
    cfg.bridge.cmdPort = UdpTransport().port();
    cfg.logging.directory = L"logs";
    cfg.backend.autoRestart = false;
    write(ini, cfg.ini());
    write(json, std::string(R"({"http":{"listen":"127.0.0.1:0"},"obs":{"enabled":false,"auto_refresh_screen":false},)") +
        R"("vdj":{"udp_listen":"127.0.0.1:)" + std::to_string(cfg.bridge.pushPort) + R"("},"extra":"keep"})");
    fs::copy_file(json, backend / L"config.example.json");
    Module module(dll);
    Host host;
    auto plugin = module.create(host);
    TVdjPluginInterface8 ui{};
    CHECK(plugin->OnGetUserInterface(&ui) == S_OK);
    HWND hwnd = ui.hWnd;
    auto click = [&](int id) { SendDlgItemMessageW(hwnd, id, BM_CLICK, 0, 0); };
    auto text = [](HWND h, int id) {
        wchar_t buf[256]{};
        GetDlgItemTextW(h, id, buf, 256);
        return std::wstring(buf);
    };
    auto wait = [&] {
        eventually([&] {
            SendMessageW(hwnd, WM_TIMER, 1, 0);
            return IsWindowEnabled(GetDlgItem(hwnd, IDC_APPLY)) && text(hwnd, IDC_PID).find(L"PID") != std::wstring::npos;
        }, 9000);
    };
    wait();
    const auto pid = text(hwnd, IDC_PID);
    HWND panel = GetDlgItem(hwnd, IDC_ARCADE_PANEL);
    CHECK(panel);
    click(IDC_ARCADE);
    CHECK(text(panel, IDC_HTTP_LISTEN) == L"127.0.0.1:0");
    CHECK(IsDlgButtonChecked(panel, IDC_LOCAL_OBS) == BST_CHECKED);
    CHECK(!IsWindowEnabled(GetDlgItem(panel, IDC_OBS_PASSWORD)));
    CHECK(IsDlgButtonChecked(panel, IDC_OBS_AUTO) == BST_UNCHECKED);
    click(IDC_IMPORT_OBS);
    CHECK(text(panel, IDC_OBS_SCENE) == L"演出");
    CHECK(text(panel, IDC_OBS_SCREEN) == L"投影");
    CHECK(text(panel, IDC_OBS_FILTER) == L"柔焦");
    CHECK(text(panel, IDC_OBS_SOURCE) == L"VJ");
    for (int id : {IDC_OBS_SCENE, IDC_OBS_SOURCE, IDC_OBS_SCREEN})
        CHECK(GetWindowLongW(GetDlgItem(panel, id), GWL_STYLE) & ES_READONLY);
    CHECK(text(panel, IDC_OBS_PASSWORD).empty());
    SetDlgItemInt(panel, IDC_OFFLINE, 6000, FALSE);
    CheckDlgButton(panel, IDC_OBS_AUTO, BST_CHECKED);
    click(IDC_ARCADE);
    const auto newPort = UdpTransport().port();
    SetDlgItemInt(hwnd, IDC_PUSH, newPort, FALSE);
    click(IDC_APPLY);
    wait();
    CHECK(text(hwnd, IDC_STATUS).find(L"已保存") != std::wstring::npos);
    CHECK(text(hwnd, IDC_PID) != pid);
    const auto saved = read(json);
    CHECK(saved.find("fixture-only") == std::string::npos);
    CHECK(saved.find("keep") != std::string::npos && saved.find("6000") != std::string::npos);
    CHECK(saved.find("127.0.0.1:" + std::to_string(newPort)) != std::string::npos);
    CHECK(Config::read(dir.path).bridge.pushPort == newPort);
    const auto savedIni = read(ini);
    click(IDC_ARCADE);
    CHECK(text(panel, IDC_OBS_SCREEN) == L"投影");
    CHECK(IsDlgButtonChecked(panel, IDC_OBS_AUTO) == BST_CHECKED);
    SetDlgItemTextW(panel, IDC_HTTP_LISTEN, L"127.0.0.1:99999");
    click(IDC_APPLY);
    wait();
    CHECK(text(hwnd, IDC_STATUS).find(L"恢复原配置") != std::wstring::npos);
    CHECK(read(json) == saved && read(ini) == savedIni);
    click(IDC_ARCADE);
    write(json, saved + "\n");
    click(IDC_APPLY);
    wait();
    CHECK(text(hwnd, IDC_STATUS).find(L"外部修改") != std::wstring::npos);
    CHECK(read(json) == saved + "\n");
    plugin.reset();
    CHECK(fs::is_regular_file(backend / L"show_state.json") && fs::is_regular_file(backend / L"records.json"));
    CHECK(!host.invalid);
    std::cout << "Arcade GUI, local OBS metadata, restart, config conflict and rollback passed.\n";
}
} // namespace

int wmain(int argc, wchar_t** argv) try {
    CHECK(argc == 2 || argc == 3 || argc == 4);
    if (argc == 4) {
        CHECK(std::wstring_view(argv[3]) == L"--arcade");
        testArcade(argv[1], argv[2]);
    } else if (argc == 3 && std::wstring_view(argv[2]) == L"--sender") testSender(argv[1]);
    else if (argc == 3) testSettings(argv[1], argv[2]);
    else testDll(argv[1]);
    return 0;
} catch (const std::exception& e) {
    std::cerr << e.what() << '\n';
    return 1;
}
