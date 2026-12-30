#include "JsonEscape.h"
#include "WinUtil.h"

#include <charconv>
#include <stdexcept>

namespace vdj {
std::string jsonString(std::string_view text) {
    if (!validUtf8(text)) throw std::invalid_argument("Invalid UTF-8 in JSON string");
    constexpr char hex[] = "0123456789abcdef";
    std::string out;
    out.reserve(text.size() + 2);
    out += '"';
    for (unsigned char c : text) {
        switch (c) {
        case '"': out += "\\\""; break;
        case '\\': out += "\\\\"; break;
        case '\b': out += "\\b"; break;
        case '\f': out += "\\f"; break;
        case '\n': out += "\\n"; break;
        case '\r': out += "\\r"; break;
        case '\t': out += "\\t"; break;
        default:
            if (c < 0x20) {
                out += "\\u00";
                out += hex[c >> 4];
                out += hex[c & 15];
            } else {
                out += static_cast<char>(c);
            }
        }
    }
    out += '"';
    return out;
}

namespace {
void trim(std::string_view& s) {
    constexpr auto spaces = " \r\n\t";
    s.remove_suffix(s.size() - (s.find_last_not_of(spaces) + 1));
    if (!s.empty()) s.remove_prefix(s.find_first_not_of(spaces));
}

bool consume(std::string_view& s, std::string_view prefix) {
    trim(s);
    if (!s.starts_with(prefix)) return false;
    s.remove_prefix(prefix.size());
    return true;
}

bool readHex(std::string_view& s, wchar_t& value) {
    if (s.size() < 4) return false;
    unsigned n = 0;
    const auto [end, ec] = std::from_chars(s.data(), s.data() + 4, n, 16);
    if (ec != std::errc{} || end != s.data() + 4) return false;
    value = static_cast<wchar_t>(n);
    s.remove_prefix(4);
    return true;
}

// The wire format only admits one string-valued "cmd" member.
bool readCommandObject(std::string_view s, std::string& out) {
    if (!consume(s, "{") || !consume(s, "\"cmd\"") || !consume(s, ":") || !consume(s, "\""))
        return false;
    while (!s.empty()) {
        const auto c = s.front();
        s.remove_prefix(1);
        if (c == '"') {
            if (!consume(s, "}")) return false;
            trim(s);
            return s.empty();
        }
        if (static_cast<unsigned char>(c) < 32) return false;
        if (c != '\\') {
            out += c;
            continue;
        }
        if (s.empty()) return false;
        const auto escape = s.front();
        s.remove_prefix(1);
        if (escape == '"' || escape == '\\' || escape == '/') {
            out += escape;
        } else if (escape == 'u') {
            wchar_t units[2]{};
            if (!readHex(s, units[0]) || (units[0] >= 0xdc00 && units[0] <= 0xdfff)) return false;
            size_t count = 1;
            if (units[0] >= 0xd800 && units[0] <= 0xdbff) {
                if (!s.starts_with("\\u")) return false;
                s.remove_prefix(2);
                if (!readHex(s, units[1]) || units[1] < 0xdc00 || units[1] > 0xdfff) return false;
                ++count;
            }
            out += utf8({units, count});
        } else {
            // Reject embedded controls (including escaped CR, LF and NUL).
            return false;
        }
    }
    return false;
}
} // namespace

std::optional<std::string> parseCommand(std::string_view packet) {
    if (packet.size() > 512 || !validUtf8(packet)) return {};
    trim(packet);
    if (packet.empty() || packet.front() == '[') return {};
    std::string cmd;
    if (packet.front() == '{') {
        if (!readCommandObject(packet, cmd)) return {};
    } else {
        cmd = packet;
    }
    if (cmd.find_first_not_of(' ') == std::string::npos) return {};
    for (unsigned char c : cmd) if (c < 32 || c == 127) return {};
    return cmd;
}
} // namespace vdj
