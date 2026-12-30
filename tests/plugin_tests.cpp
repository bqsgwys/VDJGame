#include <vdjPlugin8.h>
#include "Test.h"
#include "core/Config.h"
#include "plugin/SettingsIds.h"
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
    std::mutex mutex;
    std::string command;

    HRESULT SendCommand(const char* cmd) override {
        std::lock_guard lock(mutex);
        command = cmd;
        return S_OK;
    }
    HRESULT GetInfo(const char* cmd, double* result) override {
        if (std::strcmp(cmd, "deck 2 play") == 0) *result = playing ? 1 : 0;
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
    CheckDlgButton(ui.hWnd, IDC_ENABLE, BST_CHECKED);
    click(IDC_APPLY);
    waitComplete();
    CHECK(content(IDC_STATUS).find(L"已保存") != std::wstring::npos);
    CHECK(Config::read(dir.path).bridge.pushPort == newPort);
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
} // namespace

int wmain(int argc, wchar_t** argv) try {
    CHECK(argc == 2 || argc == 3);
    if (argc == 3) testSettings(argv[1], argv[2]);
    else testDll(argv[1]);
    return 0;
} catch (const std::exception& e) {
    std::cerr << e.what() << '\n';
    return 1;
}
