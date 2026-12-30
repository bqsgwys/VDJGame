#pragma once

#include <chrono>
#include <cstdint>
#include <optional>
#include <string>
#include <string_view>

namespace vdj {
inline constexpr std::string_view shutdownPacket = R"({"type":"vdj_shutdown"})";

struct TrackState {
    std::string deck;
    bool playing = false;
    double position = 0;
    std::string title, artist, bpm, elapsed, remain, filepath;

    bool operator==(const TrackState&) const = default;
    std::string json(std::int64_t timestampMs) const;
};

std::optional<TrackState> decodeState(std::string_view batch, const std::string& deck,
                                      double play, double position);

class PushSchedule {
public:
    using Clock = std::chrono::steady_clock;
    explicit PushSchedule(std::chrono::milliseconds heartbeat) : heartbeat_(heartbeat) {}
    bool due(const TrackState& state, Clock::time_point now) const {
        return !last_ || *last_ != state || now - sentAt_ >= heartbeat_;
    }
    void sent(const TrackState& state, Clock::time_point now) {
        last_ = state;
        sentAt_ = now;
    }
private:
    std::chrono::milliseconds heartbeat_;
    Clock::time_point sentAt_{};
    std::optional<TrackState> last_;
};
} // namespace vdj
