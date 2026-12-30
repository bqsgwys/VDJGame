#import <Foundation/Foundation.h>
#import <Metal/Metal.h>
#import <Syphon/SyphonMetalServer.h>
#include "vdjVideo8.h"
#include <cstring>
#include <new>

class Sender final : public IVdjPluginVideoFx8 {
    SyphonMetalServer *server = nil;
    id<MTLCommandQueue> queue = nil;
    void reset() {
        [server stop];
        server=nil;
        queue=nil;
    }
public:
    HRESULT OnGetPluginInfo(TVdjPluginInfo8 *info) override {
        if(!info)return -1;
        // Ask VirtualDJ for its post-videoskin recording pass even with the
        // video window closed. Publish the native texture without rescaling.
        *info={"VDJSyphon","JiSeDai","Publish master video at recording resolution","1.1",nullptr,
                VDJFLAG_VIDEO_MASTERONLY | VDJFLAG_VIDEO_FORRECORDING |
                VDJFLAG_NODOCK | VDJFLAG_EPHEMERAL};
        return S_OK;
    }
    HRESULT OnDraw() override {
        @autoreleasepool {
            void *raw=nullptr;
            TVertex *vertices=nullptr;
            if (GetTexture(VdjVideoEngineMetal,&raw,&vertices)==S_OK && raw) {
                id<MTLTexture> texture=(__bridge id<MTLTexture>)raw;
                if(!server || server.device!=texture.device) {
                    reset();
                    queue=[texture.device newCommandQueueWithMaxCommandBufferCount:3];
                    server=[[SyphonMetalServer alloc] initWithName:@"VDJGame Master" device:texture.device options:nil];
                }
                if(server.hasClients && texture.width && texture.height && texture.sampleCount==1) {
                    id<MTLCommandBuffer> buffer=[queue commandBuffer];
                    if(buffer) {
                        [server publishFrameTexture:texture onCommandBuffer:buffer
                            imageRegion:NSMakeRect(0,0,texture.width,texture.height) flipped:YES];
                        [buffer commit];
                    }
                }
            }
            return DrawDeck();
        }
    }
    HRESULT OnStop() override {reset();return S_OK;}
    HRESULT OnDeviceClose() override {reset();return S_OK;}
    ~Sender() override {reset();}
};
HRESULT DllGetClassObject(const GUID& clsid,const GUID& iid,void** out) {
    if(!out)return -1;
    *out=nullptr;
    if(memcmp(&clsid,&CLSID_VdjPlugin8,sizeof(GUID)) || memcmp(&iid,&IID_IVdjPluginVideoFx8,sizeof(GUID)))
        return CLASS_E_CLASSNOTAVAILABLE;
    *out=new (std::nothrow) Sender();
    return *out?S_OK:-1;
}
