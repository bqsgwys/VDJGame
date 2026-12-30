#include "vdjVideo8.h"
#include <dlfcn.h>
#include "../src/mac/OutputOrder.h"
#include <cassert>
#include <string>
#include <vector>
struct Mock : IVdjCallbacks8 {
    std::vector<std::string> commands;
    bool active=true, video=false;
    HRESULT SendCommand(const char* cmd) override {
        commands.emplace_back(cmd);
        if (commands.back().find("VDJSyphon")!=std::string::npos)
            active=commands.back().ends_with(" on");
        return S_OK;
    }
    HRESULT GetInfo(const char* query,double *v) override {
        *v=std::string(query).ends_with("is_video")?video:active;
        return S_OK;
    }
    HRESULT GetStringInfo(const char*,void*,int) override{return E_NOTIMPL;}
    HRESULT DeclareParameter(void*,int,int,const char*,const char*,float) override{return E_NOTIMPL;}
    HRESULT GetSongBuffer(int,int,short**) override{return E_NOTIMPL;}
};
int main(int argc, char **argv){
    assert(argc==2);
    void *module=dlopen(argv[1],RTLD_NOW|RTLD_LOCAL);
    assert(module);
    auto factory=reinterpret_cast<decltype(&DllGetClassObject)>(dlsym(module,"DllGetClassObject"));
    assert(factory);
    void *raw=nullptr;
    assert(factory(CLSID_VdjPlugin8,IID_IVdjPluginVideoFx8,&raw)==S_OK && raw);
    auto *effect=static_cast<IVdjPluginVideoFx8*>(raw);
    TVdjPluginInfo8 info{};
    assert(effect->OnGetPluginInfo(&info)==S_OK);
    assert(info.Flags & VDJFLAG_VIDEO_MASTERONLY);
    assert(info.Flags & VDJFLAG_VIDEO_FORRECORDING);
    effect->Release();
    dlclose(module);
    for (bool video:{true,false}) for (bool restored:{true,false}){
        Mock mock;
        mock.video=video;
        mock.active=restored;
        IVdjPlugin8 plugin{};
        plugin.cb=&mock;
        OutputOrder order;
        for(int i=0;i<10;i++) order.step(plugin);
        std::vector<std::string> expected;
        if(restored) expected.push_back("deck master effect_active 'VDJSyphon' off");
        if(!video) expected.push_back("deck master effect_active 'Visuals' on");
        expected.push_back("deck master effect_active 'VDJSyphon' on");
        assert(mock.commands==expected);
        assert(order.phase==OutputOrder::Phase::done);
    }
}
