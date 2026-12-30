#include "Protocol.h"
#include "JsonEscape.h"
#include "WinUtil.h"

#include <algorithm>
#include <charconv>
#include <cmath>
#include <stdexcept>

namespace vdj {
std::optional<TrackState> decodeState(std::string_view batch, const std::string& deck,
                                      double play, double position) {
    if (!validUtf8(batch) || !std::isfinite(play) || !std::isfinite(position)) return {};
    TrackState state;
    state.deck = deck;
    state.playing = play > 0.0;
    state.position = std::clamp(position, 0.0, 1.0);
    for (auto field : {&state.title, &state.artist, &state.bpm, &state.elapsed, &state.remain}) {
        const auto next = batch.find("|||");
        if (next == std::string_view::npos) return {};
        *field = batch.substr(0, next);
        batch.remove_prefix(next + 3);
    }
    if (batch.find("|||") != std::string_view::npos) return {};
    state.filepath = batch;
    return state;
}

std::string TrackState::json(std::int64_t timestampMs) const {
    if (!std::isfinite(position)) throw std::invalid_argument("Non-finite track position");
    char buf[64];
    const auto [end, ec] = std::to_chars(buf, buf + sizeof(buf), position);
    if (ec != std::errc{}) throw std::invalid_argument("Invalid position");
    return R"({"type":"track_state","ts_ms":)" + std::to_string(timestampMs) +
        R"(,"deck":)" + jsonString(deck) +
        R"(,"playing":)" + (playing ? "true" : "false") +
        R"(,"position":)" + std::string(buf, end) +
        R"(,"title":)" + jsonString(title) +
        R"(,"artist":)" + jsonString(artist) +
        R"(,"bpm":)" + jsonString(bpm) +
        R"(,"elapsed":)" + jsonString(elapsed) +
        R"(,"remain":)" + jsonString(remain) +
        R"(,"filepath":)" + jsonString(filepath) + "}";
}
} // namespace vdj
