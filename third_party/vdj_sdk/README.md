# VirtualDJ Plugin SDK v8

在这个目录放置 Atomix Productions 官方的 `vdjPlugin8.h`。工程直接引用 SDK 的接口、调用约定、导出声明和 GUID。请勿手写虚表或自行补齐标识符。

在仓库根目录运行以下命令即可下载、校验并解压头文件。已有文件会保留。

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\packaging\get_sdk.ps1
```

离线构建时，可从 [VirtualDJ 开发者页面](https://virtualdj.com/wiki/Developers.html) 取得 [VirtualDJ8_SDK_20211003.zip](https://virtualdj.com/developers/VirtualDJ8_SDK_20211003.zip)，将其中的原始头文件复制到 `third_party/vdj_sdk/vdjPlugin8.h`。参考 [官方 Basic Plugin 示例](https://virtualdj.com/wiki/Plugins_SDKv8_Example.html)。

| 用于验证的文件 | SHA-256 |
| --- | --- |
| VirtualDJ8_SDK_20211003.zip | `77C23717509838F518D3176B088B97E8242CE357C2D78CE851D70386AE9F341E` |
| vdjPlugin8.h 原始 CRLF 文件 | `06CC9B63DF2B8E3584E3F77C8FE12ABBC58D04EE38AFE9038E078055A9690297` |

SDK 文件不随仓库或安装包分发。CMake 本身不访问网络。未安装 SDK 时，首次配置默认只构建核心库和独立测试。安装 SDK 后可在原构建目录显式指定 `-DVDJ_BUILD_PLUGIN=ON`。
