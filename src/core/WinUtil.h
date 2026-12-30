#pragma once

#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#include <windows.h>
#include <atomic>
#include <filesystem>
#include <string>
#include <string_view>
#include <utility>

namespace vdj {
namespace fs = std::filesystem;

class Handle {
public:
    explicit Handle(HANDLE value = nullptr) noexcept : value_(value) {}
    ~Handle() { reset(); }
    Handle(const Handle&) = delete;
    Handle& operator=(const Handle&) = delete;
    Handle(Handle&& other) noexcept : value_(std::exchange(other.value_, nullptr)) {}
    Handle& operator=(Handle&& other) noexcept {
        if (this != &other) reset(std::exchange(other.value_, nullptr));
        return *this;
    }
    HANDLE get() const noexcept { return value_; }
    explicit operator bool() const noexcept { return value_ && value_ != INVALID_HANDLE_VALUE; }
    void reset(HANDLE next = nullptr) noexcept {
        if (*this) CloseHandle(value_);
        value_ = next;
    }
private:
    HANDLE value_;
};

class StopEvent {
public:
    StopEvent();
    bool requested() const noexcept { return stopped_.load(); }
    void request() noexcept { stopped_.store(true); SetEvent(event_.get()); }
    bool wait(DWORD ms) const noexcept { return WaitForSingleObject(event_.get(), ms) != WAIT_TIMEOUT; }
    HANDLE handle() const noexcept { return event_.get(); }
private:
    std::atomic_bool stopped_{false};
    Handle event_;
};

[[noreturn]] void winError(const char* operation, DWORD code = GetLastError());
std::wstring wide(std::string_view utf8);
std::string utf8(std::wstring_view text);
bool validUtf8(std::string_view text) noexcept;
fs::path moduleDirectory();
} // namespace vdj
