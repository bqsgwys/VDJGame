#pragma once

// The SDK supplies IVdjPlugin8 and S_OK. These are named master effects, never
// deck slots. An explicit 'on' is safe when VirtualDJ has restored the effect.
namespace vdj {
struct MasterSender {
    const char* query;
    const char* enable;
    unsigned remaining = 5;

    enum class State { waiting, active, unconfirmed };
    State step(IVdjPlugin8& host) {
        double active = 0;
        if (host.GetInfo(query, &active) == S_OK && active > 0)
            return State::active;
        if (!remaining) return State::unconfirmed;
        --remaining;
        host.SendCommand(enable);
        return State::waiting;
    }
};
inline constexpr MasterSender spoutSender{
    "deck master effect_active 'SpoutSender'", "deck master effect_active 'SpoutSender' on"};
} // namespace vdj
