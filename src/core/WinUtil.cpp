#include "WinUtil.h"

#include <stdexcept>
#include <system_error>

namespace vdj {
void winError(const char* operation, DWORD code) {
    throw std::system_error(static_cast<int>(code), std::system_category(), operation);
}

StopEvent::StopEvent() : event_(CreateEventW(nullptr, TRUE, FALSE, nullptr)) {
    if (!event_) winError("CreateEventW");
}

bool validUtf8(std::string_view text) noexcept {
    return text.empty() || (text.size() <= INT_MAX &&
        MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS, text.data(),
                            static_cast<int>(text.size()), nullptr, 0) > 0);
}

std::wstring wide(std::string_view text) {
    if (text.empty()) return {};
    if (text.size() > INT_MAX) throw std::length_error("UTF-8 input too long");
    const auto len = static_cast<int>(text.size());
    const int count = MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS, text.data(), len, nullptr, 0);
    if (!count) winError("Invalid UTF-8");
    std::wstring result(count, 0);
    if (!MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS, text.data(), len, result.data(), count))
        winError("MultiByteToWideChar");
    return result;
}

std::string utf8(std::wstring_view text) {
    if (text.empty()) return {};
    if (text.size() > INT_MAX) throw std::length_error("UTF-16 input too long");
    const auto len = static_cast<int>(text.size());
    const int count = WideCharToMultiByte(CP_UTF8, WC_ERR_INVALID_CHARS, text.data(), len,
                                          nullptr, 0, nullptr, nullptr);
    if (!count) winError("Invalid UTF-16");
    std::string result(count, 0);
    if (!WideCharToMultiByte(CP_UTF8, WC_ERR_INVALID_CHARS, text.data(), len,
                             result.data(), count, nullptr, nullptr))
        winError("WideCharToMultiByte");
    return result;
}

fs::path moduleDirectory() {
    static const wchar_t anchor = 0;
    HMODULE module = nullptr;
    if (!GetModuleHandleExW(GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS |
                            GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT, &anchor, &module))
        winError("GetModuleHandleExW");
    std::wstring name(32768, 0);
    const auto length = GetModuleFileNameW(module, name.data(), static_cast<DWORD>(name.size()));
    if (!length || length >= name.size()) winError("GetModuleFileNameW");
    name.resize(length);
    return fs::path(name).parent_path();
}
} // namespace vdj
