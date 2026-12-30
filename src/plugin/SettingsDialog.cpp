#include "SettingsDialog.h"
#include "SettingsIds.h"
#include <roapi.h>

namespace vdj {
namespace {
INT_PTR CALLBACK panelProcedure(HWND panel, UINT msg, WPARAM wParam, LPARAM) noexcept {
    if (msg == WM_COMMAND && LOWORD(wParam) == IDC_LOCAL_OBS && HIWORD(wParam) == BN_CLICKED) {
        ArcadeEdit::updateLocalControls(panel);
        return TRUE;
    }
    return FALSE;
}
}
SettingsDialog::SettingsDialog(Read read, Apply apply, std::function<void()> hidden)
    : read_(std::move(read)), apply_(std::move(apply)), hidden_(std::move(hidden)),
      thread_([this] { run(); }) {
    ready_.wait(INFINITE);
}

SettingsDialog::~SettingsDialog() {
    stop_.request();
    thread_.join();
}

void SettingsDialog::run() noexcept {
    // Keep the modeless HWND and its destruction on one thread, even when the
    // SDK invokes OnGetUserInterface and Release on different host threads.
    HMODULE dll = nullptr;
    const auto apartment = RoInitialize(RO_INIT_SINGLETHREADED);
    static const wchar_t anchor = 0;
    HWND dialog = nullptr;
    if (GetModuleHandleExW(GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS |
                           GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT, &anchor, &dll)) {
        dialog = CreateDialogParamW(dll, MAKEINTRESOURCEW(IDD_BRIDGE), nullptr, procedure,
                                    reinterpret_cast<LPARAM>(this));
    }
    if (dialog && SUCCEEDED(apartment)) {
        panel_ = CreateDialogParamW(dll, MAKEINTRESOURCEW(IDD_ARCADE), dialog, panelProcedure, 0);
        if (panel_) {
            SetWindowLongPtrW(panel_, GWLP_ID, IDC_ARCADE_PANEL);
            RECT offset{0, 27, 0, 0};
            MapDialogRect(dialog, &offset);
            SetWindowPos(panel_, HWND_TOP, 0, offset.top, 0, 0, SWP_NOSIZE | SWP_NOACTIVATE);
        }
    }
    ready_.request();
    if (!dialog) {
        if (SUCCEEDED(apartment)) RoUninitialize();
        return;
    }
    HANDLE event = stop_.handle();
    while (!stop_.requested() &&
           MsgWaitForMultipleObjects(1, &event, FALSE, INFINITE, QS_ALLINPUT) == WAIT_OBJECT_0 + 1) {
        MSG msg;
        while (!stop_.requested() && PeekMessageW(&msg, nullptr, 0, 0, PM_REMOVE)) {
            if (!IsDialogMessageW(dialog, &msg)) {
                TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
        }
    }
    DestroyWindow(dialog);
    hwnd_ = nullptr;
    if (SUCCEEDED(apartment)) RoUninitialize();
}

void SettingsDialog::display(const Config& c) {
    const auto hwnd = handle();
    const auto check = [&](int id, bool on) { CheckDlgButton(hwnd, id, on ? BST_CHECKED : BST_UNCHECKED); };
    const auto number = [&](int id, UINT n) { SetDlgItemInt(hwnd, id, n, FALSE); };
    check(IDC_ENABLE, c.backend.enabled);
    check(IDC_HIDE, c.backend.hideWindow);
    check(IDC_AUTO, c.backend.autoRestart);
    check(IDC_REVERSE, c.bridge.reverse);
    check(IDC_SPOUT, c.bridge.autoSpout);
    check(IDC_LOGGING, c.logging.enabled);
    SetDlgItemTextW(hwnd, IDC_EXE, c.backend.exePath.c_str());
    SetDlgItemTextW(hwnd, IDC_ARGS, c.backend.args.c_str());
    SetDlgItemTextW(hwnd, IDC_WORKDIR, c.backend.workdir.c_str());
    SetDlgItemTextW(hwnd, IDC_LOGDIR, c.logging.directory.c_str());
    SendDlgItemMessageW(hwnd, IDC_DECK, CB_SETCURSEL, c.bridge.deck == "1" ? 1 : c.bridge.deck == "2" ? 2 : 0, 0);
    number(IDC_GRACE, c.backend.shutdownGraceMs);
    number(IDC_POLL, c.bridge.pollIntervalMs);
    number(IDC_HEARTBEAT, c.bridge.heartbeatMs);
    number(IDC_PUSH, c.bridge.pushPort);
    number(IDC_CMD, c.bridge.cmdPort);
}

void SettingsDialog::status(const std::wstring& message) {
    SetDlgItemTextW(handle(), IDC_STATUS, message.c_str());
}

void SettingsDialog::switchPage(bool arcade) {
    if (arcade == arcade_) return;
    if (arcade && !draft_) {
        if (!panel_) { status(L"游戏服务设置面板不可用。"); return; }
        try {
            auto cfg = read_().current;
            if (auto current = collect()) cfg = std::move(*current);
            else return;
            draft_ = ArcadeEdit::load(cfg, panel_);
        } catch (...) {
            status(L"无法读取后端程序旁的 config.json。请检查文件或安装互动游戏版。");
            return;
        }
    }
    const auto hwnd = handle();
    for (auto child = GetWindow(hwnd, GW_CHILD); child; child = GetWindow(child, GW_HWNDNEXT)) {
        const int id = GetDlgCtrlID(child);
        if (id == -1 || id == 65535 || id == IDC_SPOUT || (id >= IDC_ENABLE && id <= IDC_LOGDIR))
            ShowWindow(child, arcade ? SW_HIDE : SW_SHOWNA);
    }
    arcade_ = arcade;
    RECT size{0,0,arcade ? 288L : 386L,22};
    MapDialogRect(hwnd, &size);
    SetWindowPos(GetDlgItem(hwnd, IDC_STATUS), nullptr, 0, 0, size.right, size.bottom, SWP_NOMOVE | SWP_NOZORDER | SWP_NOACTIVATE);
    ShowWindow(GetDlgItem(hwnd, IDC_IMPORT_OBS), arcade ? SW_SHOWNA : SW_HIDE);
    ShowWindow(panel_, arcade ? SW_SHOWNA : SW_HIDE);
    SetDlgItemTextW(hwnd, IDC_ARCADE, arcade ? L"返回桥接设置" : L"游戏服务设置");
    status(L"保存时会一并应用两页输入并重启后端。还原输入可丢弃两页更改。");
}

void SettingsDialog::clearArcade() {
    switchPage(false);
    draft_.reset();
    if (panel_) for (auto id : {IDC_ADMIN_PIN, IDC_P1_KEY, IDC_P2_KEY, IDC_OBS_PASSWORD})
        SetDlgItemTextW(panel_, id, L"");
}

void SettingsDialog::save(Config c) {
    try {
        const auto old = read_().current;
        const bool portsChanged = old.bridge.pushPort != c.bridge.pushPort || old.bridge.cmdPort != c.bridge.cmdPort;
        auto edit = draft_;
        if (!edit && portsChanged) {
            const auto folder = c.resolved(moduleDirectory()).backend.exePath.parent_path();
            if (fs::exists(folder / L"config.example.json") && fs::exists(folder / L"config.json"))
                edit = ArcadeEdit::load(c, nullptr);
        }
        if (edit) edit->collect(c, draft_ ? panel_ : nullptr);
        apply_({std::move(c), std::move(edit)});
        clearArcade();
        refresh(true);
    } catch (...) {
        status(L"请检查监听地址、超时（至少 100 ms）和后端路径。更换程序时请先还原输入。");
    }
}

std::optional<Config> SettingsDialog::collect() {
    Config c;
    const HWND hwnd = handle();
    const auto checked = [&](int id) { return IsDlgButtonChecked(hwnd, id) == BST_CHECKED; };
    c.backend.enabled = checked(IDC_ENABLE);
    c.backend.hideWindow = checked(IDC_HIDE);
    c.backend.autoRestart = checked(IDC_AUTO);
    c.bridge.reverse = checked(IDC_REVERSE);
    c.bridge.autoSpout = checked(IDC_SPOUT);
    c.logging.enabled = checked(IDC_LOGGING);
    const auto selected = SendDlgItemMessageW(hwnd, IDC_DECK, CB_GETCURSEL, 0, 0);
    c.bridge.deck = selected == 1 ? "1" : selected == 2 ? "2" : "master";
    struct Field { int id; const char* key; const wchar_t* message; };
    static constexpr Field fields[] = {
        {IDC_EXE, "backend.exe_path", L"请填写有效的程序路径，路径不带引号。"},
        {IDC_WORKDIR, "backend.workdir", L"请填写有效的工作目录，路径不带引号。"},
        {IDC_ARGS, "backend.args", L"启动参数必须为单行文本。"},
        {IDC_GRACE, "backend.shutdown_grace_ms", L"退出等待范围为 0 至 30000 毫秒。"},
        {IDC_POLL, "bridge.poll_interval_ms", L"轮询范围为 10 至 60000 毫秒。"},
        {IDC_HEARTBEAT, "bridge.heartbeat_ms", L"心跳范围为 10 至 600000 毫秒。"},
        {IDC_PUSH, "bridge.udp_push_port", L"推送端口范围为 1 至 65535。"},
        {IDC_CMD, "bridge.udp_cmd_port", L"指令端口范围为 1 至 65535。"},
        {IDC_LOGDIR, "logging.log_dir", L"请填写有效的日志目录，路径不带引号。"}
    };
    for (const auto& field : fields) {
        const HWND item = GetDlgItem(hwnd, field.id);
        const int length = GetWindowTextLengthW(item);
        std::wstring value(static_cast<size_t>(length) + 1, 0);
        value.resize(GetWindowTextW(item, value.data(), length + 1));
        if (!c.set(field.key, utf8(value))) {
            status(field.message);
            SetFocus(item);
            return {};
        }
    }
    if (c.bridge.reverse && c.bridge.cmdPort == c.bridge.pushPort) {
        status(L"推送端口和指令端口不能相同。");
        SetFocus(GetDlgItem(hwnd, IDC_CMD));
        return {};
    }
    return c;
}

void SettingsDialog::refresh(bool force) {
    const auto state = read_();
    const HWND hwnd = handle();
    const std::wstring label = !state.current.backend.enabled ? L"外部后端" :
        state.pid ? L"后端 PID  " + std::to_wstring(state.pid) : L"后端未运行";
    SetDlgItemTextW(hwnd, IDC_PID, label.c_str());
    if (!force && revision_ == state.revision) return;
    revision_ = state.revision;
    status(state.message);
    EnableWindow(GetDlgItem(hwnd, IDC_APPLY), !state.busy);
    EnableWindow(GetDlgItem(hwnd, IDC_RESTART), !state.busy && state.current.backend.enabled);
    EnableWindow(GetDlgItem(hwnd, IDC_RESET), !state.busy);
    EnableWindow(GetDlgItem(hwnd, IDC_ARCADE), !state.busy);
}

INT_PTR CALLBACK SettingsDialog::procedure(HWND hwnd, UINT msg, WPARAM wParam, LPARAM lParam) noexcept {
    auto* self = reinterpret_cast<SettingsDialog*>(GetWindowLongPtrW(hwnd, DWLP_USER));
    try {
        if (msg == WM_INITDIALOG) {
            self = reinterpret_cast<SettingsDialog*>(lParam);
            self->hwnd_ = hwnd;
            SetWindowLongPtrW(hwnd, DWLP_USER, lParam);
            for (auto deck : {L"master", L"1", L"2"})
                SendDlgItemMessageW(hwnd, IDC_DECK, CB_ADDSTRING, 0, reinterpret_cast<LPARAM>(deck));
            self->display(self->read_().current);
            self->refresh(true);
            return TRUE;
        }
        if (!self) return FALSE;
        if (msg == WM_SHOWWINDOW) {
            if (wParam) {
                self->refresh(true);
                SetTimer(hwnd, 1, 200, nullptr);
            } else KillTimer(hwnd, 1);
        }
        if (msg == WM_TIMER) {
            self->refresh();
            return TRUE;
        }
        if (msg == WM_CLOSE || (msg == WM_COMMAND && LOWORD(wParam) == IDCANCEL)) {
            if (ShowWindow(hwnd, SW_HIDE)) self->hidden_();
            return TRUE;
        }
        if (msg != WM_COMMAND || HIWORD(wParam) != BN_CLICKED) return FALSE;
        switch (LOWORD(wParam)) {
        case IDC_RESET:
            self->clearArcade();
            self->display(self->read_().current);
            self->refresh(true);
            return TRUE;
        case IDC_RESTART:
            self->apply_({});
            self->refresh(true);
            return TRUE;
        case IDC_APPLY:
            if (auto config = self->collect()) self->save(std::move(*config));
            return TRUE;
        case IDC_ARCADE:
            self->switchPage(!self->arcade_);
            return TRUE;
        case IDC_IMPORT_OBS:
            if (!self->arcade_) return TRUE;
            CheckDlgButton(self->panel_, IDC_LOCAL_OBS, BST_CHECKED);
            ArcadeEdit::updateLocalControls(self->panel_);
            try { self->status(ArcadeEdit::importScene(self->panel_)); }
            catch (...) { self->status(L"已选择本机认证。场景集合不可用，请手动填写源名。"); }
            return TRUE;
        }
    } catch (...) {
        SetDlgItemTextW(hwnd, IDC_STATUS, L"无法处理输入，请检查路径和字符编码。");
    }
    return FALSE;
}
} // namespace vdj
