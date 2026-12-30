#include "Test.h"

#include "core/Logger.h"
#include "core/ProcessSupervisor.h"
#include "core/Protocol.h"
#include "core/UdpTransport.h"

using namespace test;

namespace {
fs::path self() { return moduleDirectory() / "process_tests.exe"; }

Handle spawn(const fs::path& dir, const std::wstring& args) {
    const auto exe = self();
    std::wstring line = L"\"" + exe.native() + L"\" " + args;
    STARTUPINFOW startup{};
    startup.cb = sizeof(startup);
    PROCESS_INFORMATION pi{};
    if (!CreateProcessW(exe.c_str(), line.data(), nullptr, nullptr, FALSE, CREATE_NO_WINDOW,
                        nullptr, dir.c_str(), &startup, &pi)) winError("CreateProcessW test");
    CloseHandle(pi.hThread);
    return Handle(pi.hProcess);
}

Config settings(const fs::path& dir, std::wstring args) {
    Config config;
    config.logging.directory = dir;
    config.backend.exePath = self();
    config.backend.args = std::move(args);
    config.backend.workdir = dir;
    config.backend.shutdownGraceMs = 150;
    config.backend.autoRestart = false;
    return config;
}

int child(const std::wstring& arg) {
    std::cout << "child stdout" << std::endl;
    std::cerr << "child stderr" << std::endl;
    if (arg == L"--service") {
        auto cfg = Config::read(fs::current_path());
        UdpTransport receiver(cfg.bridge.pushPort);
        bool seen = false;
        while (auto packet = receiver.receive(6000, 65507)) {
            if (*packet == shutdownPacket) {
                std::ofstream("stops", std::ios::app) << "x";
                return 0;
            }
            if (!seen && packet->find("track_state") != std::string::npos) {
                write("service", std::to_string(GetCurrentProcessId()));
                seen = true;
            }
        }
        return 3;
    }
    if (arg == L"--fail") {
        std::ofstream("attempts", std::ios::app) << "x";
        return 7;
    }
    if (arg == L"--grandchild") {
        UdpTransport listener;
        write("grandchild", std::to_string(GetCurrentProcessId()) + " " +
                           std::to_string(listener.port()) + "\n");
        Sleep(20000);
        return 0;
    }
    if (arg == L"--hang") {
        write("parent", std::to_string(GetCurrentProcessId()));
        auto grandchild = spawn(fs::current_path(), L"--grandchild");
        Sleep(20000);
        return 0;
    }
    if (arg == L"--host") {
        auto cfg = settings(fs::current_path(), L"--hang");
        UdpTransport sender;
        cfg.bridge.pushPort = sender.port();
        Logger log(cfg.logging);
        StopEvent stop;
        ProcessSupervisor backend(cfg, log, stop, sender);
        backend.start();
        Sleep(20000); // Intentionally killed by the test, with no destructor.
        return 0;
    }
    if (arg.starts_with(L"--listen=")) {
        UdpTransport rx(static_cast<std::uint16_t>(std::stoi(arg.substr(9))));
        write("ready", "ok");
        if (rx.receive(5000) != shutdownPacket) return 2;
        write("graceful", "ok");
        return 0;
    }
    if (arg.starts_with(L"--mutex=")) {
        InstanceLease other(arg.substr(8).c_str());
        return other.acquired() ? 1 : 0;
    }
    return 9;
}

void singleton() {
    const std::wstring name = L"Local\\VdjTest-" + std::to_wstring(GetCurrentProcessId());
    {
        InstanceLease first(name.c_str()), second(name.c_str());
        CHECK(first.acquired() && !second.acquired());
        auto other = spawn(fs::current_path(), L"--mutex=" + name);
        CHECK(WaitForSingleObject(other.get(), 5000) == WAIT_OBJECT_0);
        DWORD exitCode = 0;
        CHECK(GetExitCodeProcess(other.get(), &exitCode) && exitCode == 0);
    }
    InstanceLease reloaded(name.c_str());
    CHECK(reloaded.acquired());
}

struct Tree {
    Handle backend, grandchild;
    std::uint16_t port = 0;

    explicit Tree(const fs::path& dir) {
        eventually([&] { return read(dir / "grandchild").ends_with('\n'); });
        DWORD childId = 0;
        std::ifstream(dir / "grandchild") >> childId >> port;
        const auto parentId = std::stoul(read(dir / "parent"));
        backend.reset(OpenProcess(SYNCHRONIZE, FALSE, parentId));
        grandchild.reset(OpenProcess(SYNCHRONIZE, FALSE, childId));
        CHECK(backend && grandchild && port);
        CHECK(WaitForSingleObject(backend.get(), 0) == WAIT_TIMEOUT);
        CHECK(WaitForSingleObject(grandchild.get(), 0) == WAIT_TIMEOUT);
    }
    void verifyClosed() const {
        CHECK(WaitForSingleObject(backend.get(), 3000) == WAIT_OBJECT_0);
        CHECK(WaitForSingleObject(grandchild.get(), 3000) == WAIT_OBJECT_0);
        UdpTransport reclaimed(port);
        CHECK(reclaimed.port() == port);
    }
};

void crash() {
    TempDir dir;
    auto host = spawn(dir.path, L"--host");
    Tree tree(dir.path);
    CHECK(TerminateProcess(host.get(), 11));
    CHECK(WaitForSingleObject(host.get(), 3000) == WAIT_OBJECT_0);
    tree.verifyClosed();
}

void supervise(const std::wstring& mode) {
    TempDir dir;
    UdpTransport sender;
    auto cfg = settings(dir.path, L"--hang");
    cfg.bridge.pushPort = sender.port();
    if (mode == L"graceful") {
        cfg.bridge.pushPort = UdpTransport().port();
        cfg.backend.args = L"--listen=" + std::to_wstring(cfg.bridge.pushPort);
        cfg.backend.shutdownGraceMs = 2000;
    } else if (mode == L"restart") {
        cfg.backend.args = L"--fail";
        cfg.backend.autoRestart = true;
    } else CHECK(mode == L"timeout");
    Logger log(cfg.logging);
    StopEvent stop;
    ProcessSupervisor backend(cfg, log, stop, sender);
    backend.start();
    backend.start();
    if (mode == L"graceful") {
        eventually([&] { return read(dir.path / "ready") == "ok"; });
        backend.shutdown();
        CHECK(read(dir.path / "graceful") == "ok");
        CHECK(read(dir.path / "bridge.log").find("expired") == std::string::npos);
    } else if (mode == L"restart") {
        eventually([&] { return read(dir.path / "bridge.log").find("suspended") != std::string::npos; }, 12000);
        backend.shutdown();
        CHECK(read(dir.path / "attempts") == "xxxxx");
        CHECK(read(dir.path / "bridge.log").find("2000 ms") != std::string::npos);
    } else {
        Tree tree(dir.path);
        const auto start = GetTickCount64();
        backend.shutdown();
        CHECK(GetTickCount64() - start >= 140 && GetTickCount64() - start < 2500);
        tree.verifyClosed();
    }
    const auto output = read(dir.path / "backend.log");
    CHECK(output.find("child stdout") != std::string::npos);
    CHECK(output.find("child stderr") != std::string::npos);
}

} // namespace

int wmain(int argc, wchar_t** argv) try {
    CHECK(argc == 2);
    const std::wstring mode = argv[1];
    if (mode.starts_with(L"--")) return child(mode);
    if (mode == L"singleton") singleton();
    else if (mode == L"crash") crash();
    else supervise(mode);
    return 0;
} catch (const std::exception& e) {
    std::cerr << e.what() << '\n';
    return 1;
}
