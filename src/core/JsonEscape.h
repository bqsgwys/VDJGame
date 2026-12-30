#pragma once

#include <optional>
#include <string>
#include <string_view>

namespace vdj {
// Includes both JSON quotes. Invalid UTF-8 is rejected, never emitted.
std::string jsonString(std::string_view text);
std::optional<std::string> parseCommand(std::string_view packet);
} // namespace vdj
