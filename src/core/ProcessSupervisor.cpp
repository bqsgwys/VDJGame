#include "ProcessSupervisor.h"

#include "Logger.h"
#include "Protocol.h"
#include "UdpTransport.h"

#include <algorithm>
#include <array>
#include <deque>
#include <memory>

namespace vdj {
namespace {
std::atomic_flag inProcess = ATOMIC_FLAG_INIT;

Handle killOnCloseJob() {
    Handle job(CreateJobObjectW(nullptr, nullptr));
    if (!job) winError("CreateJobObjectW");
    JOBOBJECT_EXTENDED_LIMIT_INFORMATION limits{};
    limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
    if (!SetInformationJobObject(job.get(), JobObjectExtendedLimitInformation, &limits, sizeof(limits)))
        winError("SetInformationJobObject");
    return job;
}

class Attributes {
public:
    Attributes() {
        SIZE_T size = 0;
        InitializeProcThreadAttributeList(nullptr, 2, 0, &size);
        if (!size) winError("Attribute list size");
        storage_ = std::make_unique<unsigned char[]>(size);
        if (!InitializeProcThreadAttributeList(get(), 2, 0, &size))
            winError("InitializeProcThreadAttributeList");
    }
    ~Attributes() { DeleteProcThreadAttributeList(get()); }
    LPPROC_THREAD_ATTRIBUTE_LIST get() const noexcept {
        return reinterpret_cast<LPPROC_THREAD_ATTRIBUTE_LIST>(storage_.get());
    }
    void add(DWORD_PTR key, void* data, SIZE_T size) {
        if (!UpdateProcThreadAttribute(get(), 0, key, data, size, nullptr, nullptr))
            winError("UpdateProcThreadAttribute");
    }
private:
    std::unique_ptr<unsigned char[]> storage_;
};
} // namespace

InstanceLease::InstanceLease(const wchar_t* name) {
    if (inProcess.test_and_set()) return;
    // The lifetime of the named object is the lock. No thread-affine ReleaseMutex.
    SetLastError(ERROR_SUCCESS);
    HANDLE mutex = CreateMutexW(nullptr, FALSE, name);
    const DWORD error = GetLastError();
    if (!mutex || error == ERROR_ALREADY_EXISTS) {
        if (mutex) CloseHandle(mutex);
        inProcess.clear();
        if (!mutex) winError("CreateMutexW", error);
        return;
    }
    mutex_.reset(mutex);
}

InstanceLease::~InstanceLease() {
    if (mutex_) {
        mutex_.reset();
        inProcess.clear();
    }
}

ProcessSupervisor::~ProcessSupervisor() { shutdown(); }

void ProcessSupervisor::start() {
    if (started_ || stop_.requested()) return;
    if (config_.backend.enabled) {
        lifetimeJob_ = killOnCloseJob();
        worker_ = std::thread([this] {
            try {
                monitor();
            } catch (...) {
                hadFailure_ = true;
                logger_.log("Backend monitor stopped unexpectedly");
            }
        });
    }
    started_ = true;
}

void ProcessSupervisor::launch() {
    const auto& settings = config_.backend;
    std::wstring line = L"\"" + settings.exePath.native() + L"\"";
    if (!settings.args.empty()) line += L" " + settings.args;

    SECURITY_ATTRIBUTES inheritable{sizeof(SECURITY_ATTRIBUTES), nullptr, TRUE};
    Handle input(CreateFileW(L"NUL", GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE,
                             &inheritable, OPEN_EXISTING, 0, nullptr));
    if (!input) winError("Open stdin");
    Handle read, write;
    if (config_.logging.enabled) {
        HANDLE r = nullptr, w = nullptr;
        if (!CreatePipe(&r, &w, &inheritable, 65536)) winError("CreatePipe");
        read.reset(r);
        write.reset(w);
        if (!SetHandleInformation(r, HANDLE_FLAG_INHERIT, 0)) winError("SetHandleInformation");
    } else {
        write.reset(CreateFileW(L"NUL", GENERIC_WRITE, FILE_SHARE_READ | FILE_SHARE_WRITE,
                                &inheritable, OPEN_EXISTING, 0, nullptr));
        if (!write) winError("Open stdout");
    }

    // Bind the outer job during creation, closing even the crash window between
    // CreateProcess and AssignProcessToJobObject. Each retry gets a fresh inner job.
    auto childJob = killOnCloseJob();
    HANDLE outer = lifetimeJob_.get();
    HANDLE stdio[]{input.get(), write.get()};
    Attributes attributes;
    attributes.add(PROC_THREAD_ATTRIBUTE_JOB_LIST, &outer, sizeof(outer));
    attributes.add(PROC_THREAD_ATTRIBUTE_HANDLE_LIST, stdio, sizeof(stdio));
    STARTUPINFOEXW startup{};
    startup.StartupInfo.cb = sizeof(startup);
    startup.StartupInfo.dwFlags = STARTF_USESTDHANDLES;
    startup.StartupInfo.hStdInput = input.get();
    startup.StartupInfo.hStdOutput = startup.StartupInfo.hStdError = write.get();
    startup.lpAttributeList = attributes.get();
    PROCESS_INFORMATION pi{};
    DWORD flags = EXTENDED_STARTUPINFO_PRESENT | CREATE_SUSPENDED;
    if (settings.hideWindow) flags |= CREATE_NO_WINDOW;
    if (stop_.requested()) return;
    if (!CreateProcessW(settings.exePath.c_str(), line.data(), nullptr, nullptr, TRUE, flags,
                        nullptr, settings.workdir.c_str(), &startup.StartupInfo, &pi))
        winError("CreateProcessW");
    Handle process(pi.hProcess), thread(pi.hThread);
    if (!AssignProcessToJobObject(childJob.get(), process.get())) {
        const auto error = GetLastError();
        TerminateProcess(process.get(), error);
        winError("AssignProcessToJobObject", error);
    }
    if (ResumeThread(thread.get()) == static_cast<DWORD>(-1)) winError("ResumeThread");
    childJob_ = std::move(childJob);
    process_ = std::move(process);
    output_ = std::move(read);
    pid_ = pi.dwProcessId;
    logger_.log("Backend started, pid=" + std::to_string(pi.dwProcessId));
}

void ProcessSupervisor::drain() noexcept {
    if (!output_) return;
    // Never block waiting for EOF: grandchildren may also hold the write end.
    std::array<char, 16384> buffer;
    for (int chunk = 0; chunk < 8; ++chunk) {
        DWORD available = 0, count = 0;
        if (!PeekNamedPipe(output_.get(), nullptr, 0, nullptr, &available, nullptr) || !available)
            return;
        if (!ReadFile(output_.get(), buffer.data(), (std::min)(available, DWORD(sizeof(buffer))),
                      &count, nullptr) || !count) return;
        logger_.backend({buffer.data(), count});
    }
}

void ProcessSupervisor::closeTree() noexcept {
    pid_ = 0;
    childJob_.reset();
    if (process_) WaitForSingleObject(process_.get(), 1000);
    drain();
    output_.reset();
    process_.reset();
}

void ProcessSupervisor::monitor() {
    std::deque<ULONGLONG> failures;
    while (!stop_.requested()) {
        bool failed = true;
        try {
            launch();
            if (stop_.requested()) return;
            HANDLE events[]{stop_.handle(), process_.get()};
            for (;;) {
                const DWORD result = WaitForMultipleObjects(2, events, FALSE, output_ ? 30 : INFINITE);
                if (result == WAIT_OBJECT_0) return;
                if (result == WAIT_FAILED) winError("WaitForMultipleObjects");
                drain();
                if (result == WAIT_OBJECT_0 + 1) break;
            }
            DWORD code = 0;
            if (!GetExitCodeProcess(process_.get(), &code)) winError("GetExitCodeProcess");
            failed = code != 0;
            logger_.log("Backend exited, code=" + std::to_string(code));
        } catch (const std::system_error& e) {
            logger_.log("Backend error " + std::to_string(e.code().value()) + " (" + e.what() + ")");
        }
        hadFailure_ = true; // Also report an early clean exit during a settings change.
        closeTree();
        if (!failed || !config_.backend.autoRestart || stop_.requested()) return;
        const auto now = GetTickCount64();
        while (!failures.empty() && now - failures.front() >= 10000) failures.pop_front();
        failures.push_back(now);
        if (failures.size() >= 5) {
            logger_.log("Backend restart suspended: 5 failures in 10s; reload to retry");
            return;
        }
        const DWORD delay = 250u << (failures.size() - 1);
        logger_.log("Retrying backend in " + std::to_string(delay) + " ms");
        if (stop_.wait(delay)) return;
    }
}

void ProcessSupervisor::shutdown() noexcept {
    if (!std::exchange(started_, false)) return;
    stop_.request();
    if (worker_.joinable()) worker_.join();
    if (!sender_.send(config_.bridge.pushPort, shutdownPacket))
        logger_.log("Could not send vdj_shutdown");
    if (process_) {
        const auto deadline = GetTickCount64() + config_.backend.shutdownGraceMs;
        while (WaitForSingleObject(process_.get(), 0) == WAIT_TIMEOUT) {
            drain();
            const auto now = GetTickCount64();
            if (now >= deadline) {
                logger_.log("Backend grace interval expired; closing job");
                break;
            }
            WaitForSingleObject(process_.get(), static_cast<DWORD>((std::min)(deadline - now, 20ULL)));
        }
    }
    closeTree();
    lifetimeJob_.reset();
}
} // namespace vdj
