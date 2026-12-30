#pragma once

#include "Config.h"

#include <thread>

namespace vdj {
class Logger;
class UdpTransport;

// Keep this lease until both the backend and all bridge sockets have closed.
class InstanceLease {
public:
    explicit InstanceLease(const wchar_t* name = LR"(Local\VdjGameBridge_BackendLock)");
    ~InstanceLease();
    InstanceLease(const InstanceLease&) = delete;
    InstanceLease& operator=(const InstanceLease&) = delete;
    bool acquired() const noexcept { return static_cast<bool>(mutex_); }
private:
    Handle mutex_;
};

class ProcessSupervisor {
public:
    ProcessSupervisor(const Config& config, Logger& logger, StopEvent& stop, UdpTransport& sender)
        : config_(config), logger_(logger), stop_(stop), sender_(sender) {}
    ~ProcessSupervisor();
    void start();
    DWORD pid() const noexcept { return pid_.load(); }
    bool failed() const noexcept { return hadFailure_.load(); }
    // Call after stopping the poller. Joins the monitor before touching its handles.
    void shutdown() noexcept;

private:
    void monitor();
    void launch();
    void drain() noexcept;
    void closeTree() noexcept;

    const Config& config_;
    Logger& logger_;
    StopEvent& stop_;
    UdpTransport& sender_;
    bool started_ = false;
    std::atomic<DWORD> pid_{0};
    std::atomic_bool hadFailure_{false};
    std::thread worker_;
    Handle lifetimeJob_, childJob_, process_, output_;
};
} // namespace vdj
