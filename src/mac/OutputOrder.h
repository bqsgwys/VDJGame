#pragma once
#include "../plugin/MasterSender.h"

// A restored sender can be ahead of Visuals in the master chain. Attach it
// last, once, and don't fight manual switches after startup.
struct OutputOrder {
    vdj::MasterSender sender{"deck master effect_active 'VDJSyphon'",
                             "deck master effect_active 'VDJSyphon' on"};
    enum class Phase { prepare, attach, done };
    Phase phase = Phase::prepare;
    void step(IVdjPlugin8& host) {
        if (phase == Phase::done) return;
        if (phase == Phase::prepare) {
            double active = 0, video = 0;
            if (host.GetInfo(sender.query,&active)==S_OK && active>0)
                host.SendCommand("deck master effect_active 'VDJSyphon' off");
            if (host.GetInfo("deck master is_video",&video)==S_OK && video==0)
                host.SendCommand("deck master effect_active 'Visuals' on");
            phase = Phase::attach;
            return;
        }
        if (sender.step(host)!=vdj::MasterSender::State::waiting) phase=Phase::done;
    }
};
