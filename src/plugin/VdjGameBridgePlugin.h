#pragma once

#include <vdjPlugin8.h>
#include <memory>

namespace vdj {
class Controller;

class VdjGameBridgePlugin final : public IVdjPlugin8 {
public:
    VdjGameBridgePlugin();
    ~VdjGameBridgePlugin() override;
    HRESULT VDJ_API OnGetPluginInfo(TVdjPluginInfo8* info) override;
    HRESULT VDJ_API OnLoad() override;
    HRESULT VDJ_API OnGetUserInterface(TVdjPluginInterface8* ui) override;
    ULONG VDJ_API Release() override;
private:
    std::unique_ptr<Controller> controller_;
};
} // namespace vdj
