#include "VdjGameBridgePlugin.h"

#include <new>

// The SDK supplies the C linkage, export declaration, GUIDs and calling convention.
HRESULT VDJ_API DllGetClassObject(const GUID& clsid, const GUID& iid, void** out) {
    if (!out) return E_POINTER;
    *out = nullptr;
    if (!IsEqualGUID(clsid, CLSID_VdjPlugin8) || !IsEqualGUID(iid, IID_IVdjPluginBasic8))
        return CLASS_E_CLASSNOTAVAILABLE;
    *out = static_cast<IVdjPlugin8*>(new (std::nothrow) vdj::VdjGameBridgePlugin());
    return *out ? S_OK : E_OUTOFMEMORY;
}
