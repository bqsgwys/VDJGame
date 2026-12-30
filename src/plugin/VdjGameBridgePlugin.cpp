#include "VdjGameBridgePlugin.h"
#include "MasterSender.h"
#include "SettingsDialog.h"
#include "core/Config.h"
#include "core/JsonEscape.h"
#include "core/Logger.h"
#include "core/ProcessSupervisor.h"
#include "core/Protocol.h"
#include "core/UdpTransport.h"

#include <algorithm>
#include <array>
#include <chrono>
#include <condition_variable>
#include <cstring>

namespace vdj {
namespace {
using namespace std::chrono;

struct Context {
    IVdjPlugin8& host;
    const BridgeConfig& config;
    Logger& log;
    StopEvent& stop;
    std::mutex callbacks;
};

class StatePoller {
public:
    StatePoller(Context& ctx, UdpTransport& push) : ctx_(ctx), push_(push) {}

    void operator()() const noexcept {
        try {
            const auto& cfg = ctx_.config;
            const std::string prefix = "deck " + cfg.deck + " ";
            const auto batch = prefix +
                "get_text '`get_title`|||`get_artist`|||`get_bpm`|||`get_time elapsed`|||"
                "`get_time remain`|||`get_filepath`'";
            const auto play = prefix + "play";
            const auto position = prefix + "get_position";
            PushSchedule schedule(milliseconds{cfg.heartbeatMs});
            auto nextQuery = steady_clock::now();
            auto nextHeartbeat = nextQuery;
            auto sender = spoutSender;
            auto nextSender = steady_clock::time_point::max();
            if (cfg.autoSpout) {
                std::error_code ec;
                if (fs::is_regular_file(moduleDirectory().parent_path() / L"VideoEffect" / L"SpoutSender.dll", ec))
                    nextSender = nextQuery + 1500ms;
                else ctx_.log.log("SpoutSender not installed in Plugins64/VideoEffect");
            }
            std::optional<TrackState> state;
            bool warned = false;
            while (!ctx_.stop.requested()) {
                if (steady_clock::now() >= nextQuery) {
                    state = query(batch, play, position);
                    nextQuery = steady_clock::now() + milliseconds{cfg.pollIntervalMs};
                }
                if (ctx_.stop.requested()) break;
                const auto now = steady_clock::now();
                bool ok = state.has_value();
                if (state && schedule.due(*state, now)) {
                    const auto ts = duration_cast<milliseconds>(system_clock::now().time_since_epoch());
                    ok = push_.send(cfg.pushPort, state->json(ts.count()));
                    if (ok) schedule.sent(*state, now);
                    nextHeartbeat = now + milliseconds{cfg.heartbeatMs};
                }
                if (!ok && !warned)
                    ctx_.log.log(state ? "State UDP send failed" : "VDJ query failed or invalid batch");
                warned = !ok;
                if (now >= nextSender) {
                    MasterSender::State result;
                    {
                        std::lock_guard lock(ctx_.callbacks);
                        if (ctx_.stop.requested()) break;
                        result = sender.step(ctx_.host);
                    }
                    if (result == MasterSender::State::waiting) {
                        nextSender = steady_clock::now() + 1s;
                    } else {
                        ctx_.log.log(result == MasterSender::State::active
                            ? "SpoutSender active on master"
                            : "SpoutSender activation unconfirmed after 5 attempts");
                        nextSender = steady_clock::time_point::max();
                    }
                }
                const auto due = (std::min)(nextSender, state ? (std::min)(nextQuery, nextHeartbeat) : nextQuery);
                const auto wait = ceil<milliseconds>(due - steady_clock::now()).count();
                if (wait > 0 && ctx_.stop.wait(static_cast<DWORD>(wait))) break;
            }
        } catch (...) {
            ctx_.log.log("State poller stopped unexpectedly");
        }
    }

private:
    std::optional<TrackState> query(const std::string& batch, const std::string& play,
                                    const std::string& position) const {
        std::array<char, 32768> text{};
        double playing = 0, fraction = 0;
        {
            std::lock_guard lock(ctx_.callbacks);
            if (ctx_.stop.requested() ||
                FAILED(ctx_.host.GetStringInfo(batch.c_str(), text.data(), static_cast<int>(text.size()))) ||
                ctx_.stop.requested() || FAILED(ctx_.host.GetInfo(play.c_str(), &playing)) ||
                ctx_.stop.requested() || FAILED(ctx_.host.GetInfo(position.c_str(), &fraction))) return {};
        }
        const auto length = strnlen_s(text.data(), text.size());
        if (length >= text.size() - 1) return {};
        return decodeState({text.data(), length}, ctx_.config.deck, playing, fraction);
    }
    Context& ctx_;
    UdpTransport& push_;
};

class CommandReceiver {
public:
    CommandReceiver(Context& ctx, UdpTransport& socket) : ctx_(ctx), socket_(socket) {}

    void operator()() const noexcept {
        try {
            while (!ctx_.stop.requested()) {
                auto packet = socket_.receive(100, 512);
                if (!packet || ctx_.stop.requested()) continue;
                auto cmd = parseCommand(*packet);
                if (!cmd) continue;
                HRESULT result;
                {
                    std::lock_guard lock(ctx_.callbacks);
                    if (ctx_.stop.requested()) break;
                    result = ctx_.host.SendCommand(cmd->c_str());
                }
                ctx_.log.log("SendCommand hr=" + std::to_string(result) + " cmd=" + jsonString(*cmd));
            }
        } catch (...) {
            ctx_.log.log("Command receiver stopped unexpectedly");
        }
    }
private:
    Context& ctx_;
    UdpTransport& socket_;
};
} // namespace

class Session {
public:
    Session(IVdjPlugin8& host, Config config)
        : config_(std::move(config)), log_(config_.logging),
          supervisor_(config_, log_, stop_, push_), ctx_{host, config_.bridge, log_, stop_, {}} {}

    void start(bool strict = false) {
        for (const auto& warning : config_.warnings) log_.log(warning);
        if (config_.bridge.reverse) {
            try {
                commands_ = std::make_unique<UdpTransport>(config_.bridge.cmdPort);
            } catch (const std::system_error& e) {
                if (strict) throw;
                log_.log("Reverse commands disabled, bind error " + std::to_string(e.code().value()));
            }
        }
        supervisor_.start();
        poller_ = std::thread(StatePoller(ctx_, push_));
        if (commands_) receiver_ = std::thread(CommandReceiver(ctx_, *commands_));
        log_.log("Bridge running, deck=" + config_.bridge.deck +
                 " push=127.0.0.1:" + std::to_string(config_.bridge.pushPort));
    }

    DWORD pid() const noexcept { return supervisor_.pid(); }
    bool reverseBound() const noexcept { return commands_ != nullptr; }
    void notifyWindowHidden() {
        // VDJ tracks its own visibility toggle separately from the native HWND.
        // Notify it off the window thread so it can synchronously message the dialog.
        std::lock_guard lock(ctx_.callbacks);
        if (!stop_.requested())
            ctx_.host.SendCommand("deck master effect_show_gui 'VdjGameBridge' off");
    }
    bool startupOK(const StopEvent& closing) const noexcept {
        if (!config_.backend.enabled) return true;
        const auto deadline = GetTickCount64() + 4000;
        ULONGLONG runningSince = 0;
        while (!closing.requested() && !supervisor_.failed() && GetTickCount64() < deadline) {
            if (pid() && !runningSince) runningSince = GetTickCount64();
            if (runningSince && GetTickCount64() - runningSince >= 1000) return true;
            closing.wait(25);
        }
        return false;
    }

    ~Session() {
        stop_.request();
        if (commands_) push_.send(commands_->port(), {}); // Wake select immediately.
        // Never hold the callback mutex across joins. No state can follow vdj_shutdown.
        if (poller_.joinable()) poller_.join();
        if (receiver_.joinable()) receiver_.join();
        supervisor_.shutdown();
        log_.log("Bridge stopped");
    }
private:
    Config config_;
    Logger log_;
    StopEvent stop_;
    UdpTransport push_;
    std::unique_ptr<UdpTransport> commands_;
    ProcessSupervisor supervisor_;
    Context ctx_;
    std::thread poller_, receiver_;
};

// The lease spans all restarts. Only the controller worker swaps live sessions.
// No UI or callback mutex is held while waiting for an old backend or SDK call.
class Controller {
public:
    explicit Controller(IVdjPlugin8& host) : host_(host) {
        if (!lease_.acquired()) return;
        state_.current = Config::read(dir_);
        session_ = std::make_unique<Session>(host_, state_.current.resolved(dir_));
        session_->start();
        state_.message = state_.current.warnings.empty()
            ? L"保存时会重启后端。仅重启使用已生效的配置，不保存输入。"
            : L"配置有缺失或无效项，已使用默认值。请检查并保存。";
        if (state_.current.bridge.reverse && !session_->reverseBound())
            state_.message = L"反向控制端口被占用，请修改指令端口。";
        dialog_ = std::make_unique<SettingsDialog>(
            [this] {
                std::lock_guard lock(mutex_);
                state_.pid = session_ ? session_->pid() : 0;
                return state_;
            },
            [this](SettingsChange settings) {
                std::lock_guard lock(mutex_);
                if (closing_.requested() || state_.busy) return;
                pending_ = std::move(settings);
                state_.busy = true;
                state_.message = L"正在检查配置并切换服务，请稍候…";
                ++state_.revision;
                wake_.notify_one();
            },
            [this] {
                std::lock_guard lock(mutex_);
                hidden_ = true;
                wake_.notify_one();
            });
        worker_ = std::thread([this] { run(); });
    }

    HWND window() const { return dialog_ ? dialog_->handle() : nullptr; }

    ~Controller() {
        {
            std::lock_guard lock(mutex_);
            closing_.request();
        }
        wake_.notify_one();
        if (worker_.joinable()) worker_.join();
        dialog_.reset();
        session_.reset();
    }

private:
    void run() noexcept {
        while (!closing_.requested()) {
            std::unique_lock lock(mutex_);
            wake_.wait(lock, [&] { return closing_.requested() || state_.busy || hidden_; });
            if (closing_.requested()) break;
            if (std::exchange(hidden_, false)) {
                lock.unlock();
                if (session_ && !IsWindowVisible(window())) session_->notifyWindowHidden();
                continue;
            }
            auto request = std::move(pending_);
            lock.unlock();
            std::wstring result;
            try {
                result = apply(std::move(request));
            } catch (...) {
                result = L"操作失败，请检查文件权限和插件日志。";
            }
            lock.lock();
            state_.message = std::move(result);
            state_.busy = false;
            ++state_.revision;
        }
    }

    std::wstring apply(SettingsChange change) {
        const auto& request = change.plugin;
        const auto previous = state_.current;
        auto next = request.value_or(previous);
        auto resolved = next.resolved(dir_);
        std::error_code ec;
        if (resolved.backend.enabled) {
            if (!fs::is_regular_file(resolved.backend.exePath, ec)) return L"未找到后端程序。请检查程序路径。";
            if (!fs::is_directory(resolved.backend.workdir, ec)) return L"工作目录不存在，请检查目录。";
        }
        if (resolved.logging.enabled) {
            fs::create_directories(resolved.logging.directory, ec);
            if (ec) return L"无法创建日志目录，请检查路径和权限。";
        }
        const bool reusingPush = previous.backend.enabled && next.bridge.cmdPort == previous.bridge.pushPort;
        const bool reusingCmd = previous.bridge.reverse && next.bridge.pushPort == previous.bridge.cmdPort;
        if (next.bridge.reverse && !reusingPush &&
            (!previous.bridge.reverse || next.bridge.cmdPort != previous.bridge.cmdPort)) {
            try {
                UdpTransport probe(next.bridge.cmdPort);
            } catch (...) {
                return L"指令端口不可用，当前配置未变。";
            }
        }
        if (next.backend.enabled && !reusingCmd &&
            (!previous.backend.enabled || next.bridge.pushPort != previous.bridge.pushPort)) {
            try {
                UdpTransport probe(next.bridge.pushPort);
            } catch (...) {
                return L"推送端口不可用，当前配置未变。";
            }
        }
        std::unique_ptr<FileUpdate> update, arcade;
        if (request) {
            try {
                if (const auto& json = change.arcade) {
                    if (!json->unchanged()) return L"config.json 已被外部修改。请还原输入后重试。";
                    arcade = std::make_unique<FileUpdate>(json->path, json->updated);
                }
                update = std::make_unique<FileUpdate>(dir_, next);
            } catch (...) { return L"无法写入配置，请检查插件目录权限或配置长度。"; }
        }
        std::unique_ptr<Session> old;
        {
            std::lock_guard lock(mutex_);
            old = std::move(session_);
        }
        old.reset();
        if (closing_.requested()) return {};
        std::unique_ptr<Session> fresh;
        try {
            fresh = std::make_unique<Session>(host_, std::move(resolved));
            fresh->start(true);
            if (!fresh->startupOK(closing_)) throw std::runtime_error("Backend startup failed");
            if (update) update->commit();
            if (arcade) arcade->commit();
            std::lock_guard lock(mutex_);
            session_ = std::move(fresh);
            state_.current = std::move(next);
            return request ? L"已保存并应用配置。" : L"后端已重启。";
        } catch (...) {
            fresh.reset();
            const bool iniRestored = !update || update->rollback();
            const bool restored = (!arcade || arcade->rollback()) && iniRestored;
            if (closing_.requested()) return {};
            try {
                auto fallback = std::make_unique<Session>(host_, previous.resolved(dir_));
                fallback->start();
                std::lock_guard lock(mutex_);
                session_ = std::move(fallback);
            } catch (...) {
                return L"服务重启失败，原服务也无法启动。请检查日志后重试。";
            }
            return restored ? L"启动失败，已恢复原配置。请检查后端路径、参数和端口。"
                            : L"服务启动失败，配置恢复失败。请检查插件目录的备份。";
        }
    }

    InstanceLease lease_;
    IVdjPlugin8& host_;
    const fs::path dir_ = moduleDirectory();
    StopEvent closing_;
    std::mutex mutex_;
    std::condition_variable wake_;
    SettingsState state_;
    bool hidden_ = false;
    SettingsChange pending_;
    std::unique_ptr<Session> session_;
    std::unique_ptr<SettingsDialog> dialog_;
    std::thread worker_;
};

VdjGameBridgePlugin::VdjGameBridgePlugin() { cb = nullptr; }
VdjGameBridgePlugin::~VdjGameBridgePlugin() = default;

HRESULT VDJ_API VdjGameBridgePlugin::OnGetPluginInfo(TVdjPluginInfo8* info) {
    if (!info) return E_POINTER;
    *info = {"VdjGameBridge", "JiSeDai", "Local game bridge for VirtualDJ", "1.0.0", nullptr,
             VDJFLAG_NODOCK | VDJFLAG_EPHEMERAL};
    return S_OK;
}

HRESULT VDJ_API VdjGameBridgePlugin::OnLoad() {
    if (controller_) return S_OK;
    if (!cb) return E_POINTER;
    try {
        controller_ = std::make_unique<Controller>(*this);
        return S_OK;
    } catch (...) {
        OutputDebugStringW(L"VdjGameBridge: initialization failed\n");
        return E_FAIL;
    }
}

HRESULT VDJ_API VdjGameBridgePlugin::OnGetUserInterface(TVdjPluginInterface8* ui) {
    if (!ui) return E_POINTER;
    if (!controller_ || !controller_->window()) return E_FAIL;
    *ui = {};
    ui->Type = VDJINTERFACE_DIALOG;
    ui->hWnd = controller_->window();
    return S_OK;
}

ULONG VDJ_API VdjGameBridgePlugin::Release() {
    controller_.reset();
    delete this;
    return 0;
}
} // namespace vdj
