#import <Foundation/Foundation.h>
#include <arpa/inet.h>
#include <fcntl.h>
#include <unistd.h>
#include <cstring>
#include <cmath>
#include <new>
#include "vdjPlugin8.h"
#include "OutputOrder.h"

// Run the SDK callbacks on the application run loop. No thread or block from
// this bundle may outlive Release(). The independently managed web server can
// stay up when the DJ closes VirtualDJ.
class Bridge final : public IVdjPlugin8 {
    int fd = -1;
    CFRunLoopTimerRef timer = nullptr;
    sockaddr_in server{};
    OutputOrder output;
    unsigned ticks = 0;
    void update() {
        @autoreleasepool {
            if (ticks++ % 5 == 0) output.step(*this);
            char fields[16384]{};
            const char *query = "deck master get_text '`get_title`|||`get_artist`|||`get_bpm`|||`get_time elapsed`|||`get_time remain`'";
            double playing=0, pos=0;
            GetInfo("deck master play",&playing);
            GetInfo("deck master get_position",&pos);
            NSArray *a = nil;
            if (GetStringInfo(query,fields,sizeof(fields)) == S_OK && memchr(fields,0,sizeof(fields)))
                a = [[NSString stringWithUTF8String:fields] componentsSeparatedByString:@"|||"];
            if (a.count!=5) a = @[@"",@"",@"",@"",@""];
            NSDictionary *msg = @{@"type":@"track_state", @"deck":@"master",
                @"ts_ms":@((long long)(NSDate.date.timeIntervalSince1970*1000)),
                @"playing":@(playing>0), @"position":@(std::isfinite(pos)?pos:0),
                @"title":a[0],@"artist":a[1],@"bpm":a[2],@"elapsed":a[3],@"remain":a[4],
                @"filepath":@""};
            NSData *data = [NSJSONSerialization dataWithJSONObject:msg options:0 error:nil];
            if (data.length) sendto(fd,data.bytes,data.length,MSG_DONTWAIT,(sockaddr*)&server,sizeof(server));
            // Only accept replies from the game's loopback socket. The Go
            // backend sends commands from its existing state listener.
            for (int i=0;i<8;i++) {
                char buf[513]; sockaddr_in from{}; socklen_t len=sizeof(from);
                ssize_t n=recvfrom(fd,buf,sizeof(buf),MSG_DONTWAIT,(sockaddr*)&from,&len);
                if(n<0)break;
                if(n==0 || n>512 || from.sin_addr.s_addr!=server.sin_addr.s_addr || from.sin_port!=server.sin_port) continue;
                id obj=[NSJSONSerialization JSONObjectWithData:[NSData dataWithBytes:buf length:n] options:0 error:nil];
                if(![obj isKindOfClass:NSDictionary.class]||[obj count]!=1)continue;
                NSString *cmd=obj[@"cmd"];
                if(![cmd isKindOfClass:NSString.class]||!cmd.length||
                   [cmd rangeOfCharacterFromSet:NSCharacterSet.controlCharacterSet].location!=NSNotFound)continue;
                SendCommand(cmd.UTF8String);
            }
        }
    }
public:
    HRESULT OnGetPluginInfo(TVdjPluginInfo8 *info) override {
        if(!info) return -1;
        *info={"VdjGameBridge","JiSeDai","VDJGame loopback and master Syphon output","1.0",nullptr,VDJFLAG_NODOCK|VDJFLAG_EPHEMERAL};
        return S_OK;
    }
    HRESULT OnLoad() override {
        if(timer) return S_OK;
        if(!cb) return -1;
        fd=socket(AF_INET,SOCK_DGRAM,0);
        if(fd<0)return -1;
        fcntl(fd,F_SETFD,FD_CLOEXEC);
        server.sin_family=AF_INET;server.sin_len=sizeof(server);
        server.sin_addr.s_addr=htonl(INADDR_LOOPBACK);
        server.sin_port=htons(19527);
        sockaddr_in local=server;local.sin_port=htons(19528);
        if(bind(fd,(sockaddr*)&local,sizeof(local))<0){close(fd);fd=-1;return -1;}
        CFRunLoopTimerContext ctx{0,this,nullptr,nullptr,nullptr};
        timer=CFRunLoopTimerCreate(nullptr,CFAbsoluteTimeGetCurrent()+1,0.2,0,0,
            [](CFRunLoopTimerRef,void *ptr){static_cast<Bridge*>(ptr)->update();},&ctx);
        if(!timer)return -1;
        CFRunLoopAddTimer(CFRunLoopGetMain(),timer,kCFRunLoopCommonModes);
        return S_OK;
    }
    ~Bridge() override {
        if(timer){CFRunLoopTimerInvalidate(timer);CFRelease(timer);}
        if(fd>=0)close(fd);
    }
};

HRESULT DllGetClassObject(const GUID& clsid,const GUID& iid,void** out) {
    if(!out)return -1;
    *out=nullptr;
    if(memcmp(&clsid,&CLSID_VdjPlugin8,sizeof(GUID)) || memcmp(&iid,&IID_IVdjPluginBasic8,sizeof(GUID)))
        return CLASS_E_CLASSNOTAVAILABLE;
    *out=new (std::nothrow) Bridge();
    return *out?S_OK:-1;
}
