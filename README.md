# VdjGameBridge

仓库包含 Windows x64 的 VirtualDJ 8 自启插件、Go 游戏服务与一个可选的 Python 验证后端。插件通过 SDK 获取曲目和进度，并接收反向 VDJScript。游戏服务可以在 Linux、macOS 和 Windows 上独立开发和联调。

[清华 GitLab 发布页](https://git.tsinghua.edu.cn/JiSeDai/vdjgame/-/releases) · [GitHub 发布页](https://github.com/bqsgwys/VDJGame/releases) · [Apple 芯片 Mac 游戏服务](https://github.com/bqsgwys/VDJGame/releases/latest/download/VdjArcadeCore-macOS-arm64.tar.gz) · [Mac 版插件、Syphon 输出和局域网配置](docs/macos.md)

## 从新机器复现

[执行与验收清单](AGENT.md) · [架构、配置与故障排查](Design.md) · [游戏 SDK 和现场部署](VdjArcadeCore/README.md)

以下命令均从仓库根目录运行。只有构建 Go 服务时需要 [Go 1.22 或更高版本](https://go.dev/doc/install)，用 `go version` 和 `go env GOHOSTOS GOHOSTARCH` 检查当前工具链。首次获取模块、SDK 或测试工具时需要联网或准备相应缓存。

| 想复现的内容 | 开发机 | 命令 | 产物 |
| --- | --- | --- | --- |
| 本机运行 Go 服务及网页 | Linux / macOS | `sh VdjArcadeCore/scripts/build.sh native` | `VdjArcadeCore/dist/native/game_server` |
| 为演出电脑交叉编译 Go 服务 | Linux / macOS | `sh VdjArcadeCore/scripts/build.sh windows-amd64` | `VdjArcadeCore/dist/windows-amd64/game_server.exe` |
| 仅构建 Windows 后端 | Windows x64 | `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\VdjArcadeCore\scripts\build_windows.ps1` | `VdjArcadeCore\dist\game_server.exe` |
| 从源码构建 DLL 与 Go 整合包 | Windows x64 + MSVC | `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\packaging\pack_release.ps1 -Arcade` | `dist\VdjGameBridge_Arcade.zip` |
| 直接在演出电脑安装 | Windows x64 | 解压 [互动版](https://github.com/bqsgwys/VDJGame/releases/latest/download/VdjGameBridge-Arcade-Spout-win-x64.zip)，退出 VirtualDJ，双击 `install.bat`。需要主画面发送时使用 `install.bat -Spout` | `Plugins64\AutoStart` |

`sh` 脚本在构建机执行 Go 测试与 `go vet`，然后编译目标程序，复制配置模板、外部游戏和适用的防火墙脚本。脚本支持 `linux-amd64`、`linux-arm64`、`darwin-amd64`、`darwin-arm64` 目标。`darwin-arm64` 适用于 Apple 芯片 Mac。运行交叉编译的程序需要对应系统和架构。[完整命令和本机预演步骤](VdjArcadeCore/README.md#跨平台构建) 包含无 VirtualDJ、无 OBS 的联调方法及浏览器测试依赖。

### 非 Windows 开发机如何完成整合包

`CMakeLists.txt` 对 C++ 工程要求 Windows、MSVC 和 x64，核心测试也使用 Win32。Go 的 `GOOS` 只控制后端。需要自行构建插件时，可在 Windows x64 实机、虚拟机或构建节点上使用 [Microsoft C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/)，勾选“使用 C++ 的桌面开发”、Windows SDK、CMake 工具，再装 Go。在全新工作副本用 `git switch --detach <提交号>` 对齐开发机已推送的提交，核对 `git rev-parse HEAD` 后运行表中的 `-Arcade` 命令。无需把开发机的 `config.json`、OBS 密码或演出状态传到构建机。

若只改 Go 后端，可复用已发布互动版的 DLL。把干净构建的 `dist/windows-amd64/game_server.exe` 及变更的示例资源复制到解压包的 `backend\`，保留安装包的默认配置，退出 VirtualDJ 后执行该包的 `install.bat`。安装器会核对文件并更新清单。只改外部游戏时，按 [外部双页游戏开发指南](VdjArcadeCore/README.md) 放入游戏目录后热重载即可。

## 互动游戏版

[下载支持 Spout 的 Windows 互动版](https://github.com/bqsgwys/VDJGame/releases/latest/download/VdjGameBridge-Arcade-Spout-win-x64.zip) · [首次部署、OBS 配置与双页游戏开发指南](VdjArcadeCore/README.md) · [旧版 1.0.0](https://github.com/bqsgwys/VDJGame/releases/download/arcade-01c8cd42d777/VdjGameBridge-Arcade-1.0.0-win-x64.zip)

已有互动版可下载 [ANISO 游戏热更新包](https://github.com/bqsgwys/VDJGame/releases/latest/download/ANISO-Games.zip)，包含星糖连消、贪吃蛇、落块、华容道，以及联动版的潮汐战线、夜港突围和星轨速递。将包内的 `custom` 目录合并到游戏服务程序旁，保留全部七个 `aniso_*` 子目录，回到待机后在控台点「热重载外部游戏」。[操作和计分说明](VdjArcadeCore/README.md#星糖系列)

待机时可在 `/admin` →「局势控制」点「AUTO 开启大屏演示」。真人开局自动接管。旧服务仅更新游戏包仍可手动游玩。使用 AUTO 请升级 Windows 互动版或 [Mac 游戏服务](https://github.com/bqsgwys/VDJGame/releases/latest/download/VdjArcadeCore-macOS-arm64.tar.gz) 和七款游戏，刷新控台与大屏。

此包将 Go 游戏服务装入同一个 `backend\` 目录，取代 Python 验证后端。退出 VirtualDJ 后运行 `install.bat` 即可升级。默认使用 TCP 8080，打开 [手机控台](http://127.0.0.1:8080/admin) 或 [OBS 大屏](http://127.0.0.1:8080/screen)。两台玩家手机使用主机局域网地址的 `/play/p1` 和 `/play/p2`。默认监听全部网卡，口令为空，请仅在可信网络使用。防火墙脚本需手动运行。

从源码构建整合包可执行 `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\packaging\pack_release.ps1 -Arcade`。此命令需要 Go 1.22+ 和下述插件构建工具，输出 `dist\VdjGameBridge_Arcade.zip`。原验证版保留在独立目录。

### 自动向 OBS 发送 VirtualDJ 主画面（Windows x64，可选）

退出 VirtualDJ 后，在解压目录的 PowerShell 里执行以下命令。普通安装不会下载第三方插件。

~~~powershell
.\install.bat -Spout
~~~

安装器从 [leadedge/SpoutVDJ v2009](https://github.com/leadedge/SpoutVDJ/releases/tag/v2009) 获取上游原包，核对 ZIP 和 DLL 的 SHA-256，单独安装 `Plugins64\VideoEffect\SpoutSender.dll`。离线安装可运行 `.\install.bat -SpoutArchive "D:\SpoutVDJ_V2009.zip"`。已有不同版本时停止并恢复桥接文件。独立插件由 Lynn Jarvis / Leading Edge 提供，采用 [LGPL-3.0](https://github.com/leadedge/SpoutVDJ/blob/v2009/LICENSE)，[源代码](https://github.com/leadedge/SpoutVDJ/tree/v2009/SpoutSender64) 和二进制由上游分发。卸载桥接保留该插件。

1. 启动 VirtualDJ。桥接设置里的“启动时启用主输出 SpoutSender”对应 INI 的 `[bridge]` 下的 `spout_autostart=1`。已有插件也可以直接勾选并保存。
2. 在 OBS 的节目场景顶层添加一个 **Spout2 Capture**，选择 **VDJSpoutSender64 master**，再放一个浏览器源打开 `http://127.0.0.1:8080/screen`。来源任意命名，服务按类型识别并按基础画布持续校准。Mac 上用 Syphon Client 接收 [VDJSyphon](docs/macos.md) 或已有的 vdjsyphon4arm 发送器。
3. 桥接在会话启动约 1.5 秒后通过 SDK 查询主输出，只在需要时发送 `deck master effect_active 'SpoutSender' on`，最多尝试 5 次。确认启用后即停止检查，允许手动关闭。重新启动桥接会再次应用设置。此功能不依赖反向 UDP 指令，也不会打开全屏输出或启动 OBS。
4. 若 OBS 找不到画面，先检查 VideoEffect 目录、主输出视频渲染和 OBS 的 Spout2 接收插件。日志 `bridge.log` 中的 `SpoutSender active on master` 表示 VirtualDJ 已确认效果启用。还需在 OBS 中检查实际画面。

安装器回归测试可在仓库根目录执行 `.\tests\spout_install.ps1 -Package .\dist\VdjGameBridge_Arcade -Archive "D:\SpoutVDJ_V2009.zip"`。测试使用独立目录，需要先退出 VirtualDJ。

## Python 验证版现场安装

1. [下载 Windows x64 分发包](https://github.com/bqsgwys/VDJGame/releases/download/arcade-01c8cd42d777/VdjGameBridge-1.0.0-win-x64.zip)，完整解压，先退出 VirtualDJ。
2. 双击解压目录内的 **install.bat**。安装成功后打开 VirtualDJ。
3. 使用随包的验证后端时，访问 [本机监视页面](http://127.0.0.1:19529/)，播放曲目并检查歌名、BPM 和进度。**页面的测试按钮会尝试播放采样 1，可能出声。请在演出前测试。**
4. 退出 VirtualDJ 时后端也会关闭。卸载时先退出 VirtualDJ，再双击 **uninstall.bat**。

安装和卸载只需当前用户对插件目录有写入权限。脚本依次检查 `%LOCALAPPDATA%\VirtualDJ\Plugins64`、`%USERPROFILE%\Documents\VirtualDJ\Plugins64` 和注册表中的 VirtualDJ `HomeFolder`。找到后将 DLL、INI 和整个 `backend\` 放在 `Plugins64\AutoStart\` 下。首次安装遇到同名文件会停止。升级会保留通过设置窗口修改过的 INI。卸载依据安装清单和哈希清理文件，修改过的 INI 会备份为 `VdjGameBridge.ini.时间戳.bak`，其他插件、游戏存档与日志保留。

如需指定非默认数据目录，可用 `install.bat -HomeFolder "D:\VirtualDJ"`，卸载时使用同一参数。路径指向包含 `Plugins64` 的数据目录。

## 在 VirtualDJ 中配置

先还原 VirtualDJ 主窗口，打开 **Master 效果列表 → AutoStart → VdjGameBridge 旁的齿轮**。也可以将以下 [VDJScript 动作](https://virtualdj.com/manuals/virtualdj/appendix/vdjscriptverbs.html) 用于自定义按钮。

```text
deck master effect_show_gui 'VdjGameBridge' on
```

VirtualDJ 8.5 在后台启动后，首次脚本请求有时只会初始化窗口。若未显示，请单独执行一次 `deck master effect_show_gui 'VdjGameBridge' off`，稍等一秒，再执行上面的 `on`。已打开后可直接使用窗口里的关闭按钮。

![VirtualDJ 内的 VdjGameBridge 设置窗口](docs/settings.png)

- **游戏服务设置** 在互动游戏版中可修改访问码、HTTP 监听、OBS 联动和房间选项。点击“从 OBS 读取”可根据已保存的节目场景填写能唯一识别的来源。默认通过回环地址在连接时使用本机 OBS 认证，无需复制密码。核对后点击“保存并重启后端”。[本机认证与手动配置说明](VdjArcadeCore/README.md#obs-单场景)
- **保存并重启后端** 校验输入，原子替换 DLL 旁的 UTF-8 INI，在后台关闭旧服务并应用新设置。目标文件不存在或新端口冲突时会提示。若启动阶段检测到进程失败，会恢复旧 INI 并尝试重新启动原服务。
- **仅重启后端** 使用已生效的配置，保留窗口里的未保存输入。可用它解除连续崩溃后的暂停。
- **还原输入** 从当前运行配置重新填入表单。右上角显示受管后端的 PID。切换服务期间 VirtualDJ 可继续运行，游戏状态流会短暂中断。
- 手动编辑 INI 时请先退出 VirtualDJ。界面保存会重写支持的字段，手写注释和未知键不会保留。调试时可参考 [完整模板](packaging/VdjGameBridge.ini.template)。

| 选项 | 默认值 | 说明 |
| --- | --- | --- |
| 后端程序、工作目录 | `backend\game_server.exe`、`backend` | 相对路径以 DLL 所在目录为基准，支持绝对路径、中文及空格。路径不带引号，启动参数单独填 |
| 自动启动、隐藏窗口、异常重启 | 均开启 | 设置 `[backend] enabled=0` 可连接外部启动的服务 |
| 退出等待 | 1500 ms | 0–30000 ms，超时后回收进程树 |
| 目标碟机 | `master` | 也可选择 `1` 或 `2` |
| 轮询、心跳 | 200、1000 ms | 轮询范围 10–60000，心跳范围 10–600000。字段变化立即推送，间隔内可补发最近状态 |
| 状态推送、反向指令 | UDP 19527、19528 | 仅 IPv4 回环，端口范围 1–65535。启用反向控制时两个端口须不同 |
| 日志 | `%LOCALAPPDATA%\VdjGameBridge\logs` | `bridge.log` 记录插件事件与命令，`backend.log` 合并子进程输出和错误。每个文件限制 1 MiB，另保留一份轮转文件 |

**仅在可信电脑开启反向控制。** 本机其他进程也可以向指令端口发送 VDJScript。仅需显示状态时，取消“接收 VDJScript”并保存。状态包包含本机曲目完整路径。仅将后端可执行文件替换为可信程序。

## 接入真实小游戏

将游戏后端和运行资源整理为独立目录，入口放在目录根部并命名为 `game_server.exe`。Go 单文件程序可单独放入。PyInstaller 的 onedir 产物须连同 `_internal` 等依赖一起放入。不要放入开发环境文件、凭据或源码仓库。

**推荐重新打包。** 下面的参数会跳过验证后端的冻结步骤，用指定目录组装新 ZIP。

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\packaging\pack_release.ps1 -BackendDir "D:\GameBuild\runtime"
```

**直接替换已有分发目录。** 将 `dist\VdjGameBridge_Release\backend\` 整个目录换成上述运行目录。检查 `VdjGameBridge.ini` 的 `exe_path`、`workdir` 和 `args`，然后完整重新压缩 `VdjGameBridge_Release` 文件夹。直接替换不会修改原 ZIP。更新已安装的后端时，关闭 VDJ 后再用新包安装。

后端应长期保持前台进程运行，不要在派生工作进程后立即退出。插件会隐藏控制台。验证后端会从上一级 INI 读取 UDP 端口。自研后端也应读取相同设置或使用匹配的命令行参数。

| 方向 | 数据与处理 |
| --- | --- |
| 插件 → 游戏 | 在 `127.0.0.1:19527` 接收，每个 UDP 数据报是一条 UTF-8 JSON。展示字段变化和心跳都发送完整状态 |
| 游戏 → 插件 | 发往 `127.0.0.1:19528`，纯文本或单字段 JSON，如 `{"cmd":"sampler_play 1"}`。数据报最多 512 字节，不允许内嵌控制字符 |
| 关闭 | 收到 `{"type":"vdj_shutdown"}` 后立即停止服务、释放端口并退出。受管进程超时会被终止 |

```json
{
  "type": "track_state",
  "ts_ms": 1735531200000,
  "deck": "master",
  "playing": true,
  "position": 0.342,
  "title": "测试 🎧",
  "artist": "Bridge Probe",
  "bpm": "165.00",
  "elapsed": "1:02.0",
  "remain": "1:58.0",
  "filepath": "D:\\Music\\测试 🎧.mp3"
}
```

`ts_ms` 是 Unix 毫秒时间戳，`position` 在 0 到 1 之间。BPM、时间和路径保留宿主提供的字符串，空碟机时可为空。UDP 无送达确认，页面的发送提示只表示已发出。验证页面的 HTTP 端口默认 19529，可用后端参数 `--http-port 19530` 修改。替换验证后端后，是否提供 HTTP 页面由游戏决定。

## 构建与验证

需要 Windows 10/11 x64、支持 C++20 的 MSVC、Windows SDK 和 CMake 3.21 或更高版本。Visual Studio 2026 请用配套 CMake。勾选“使用 C++ 的桌面开发”和 CMake 工具。DLL 和核心库采用静态运行时，Release 使用 `/MT`，Debug 使用 `/MTd`。

**一键构建** 请先退出 VirtualDJ，以免占用单实例锁。打包脚本可从 Visual Studio Build Tools 定位 CMake，并按 [SDK 说明](third_party/vdj_sdk/README.md) 获取官方头文件。默认验证包另需 x64 Python 3.9+ 和 PyInstaller 6.x，脚本会在项目内的 `.venv` 准备打包工具。首次下载 SDK 或依赖需要联网。可用 `-Python` 传入已有 PyInstaller 的解释器。

Python 验证版 1.0.0 采用 Visual Studio Build Tools 2026、MSVC 19.52、Windows SDK 10.0.26100、CMake 4.3.1、Python 3.11 和 PyInstaller 6.22.3 构建。[验证版记录](docs/verification.md) 仅对应原 Python 包。互动版使用 Go，验收入口见 [AGENT.md](AGENT.md)。

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\packaging\pack_release.ps1
```

产物为 `dist\VdjGameBridge_Release\` 和 `dist\VdjGameBridge_Release.zip`。重新运行会替换这两处生成物。默认打包会运行 CTest，检查 DLL 的机器类型、导出和动态运行库依赖，验证冻结后的 EXE，再在独立测试目录运行安装、升级、卸载和重装。

**无需 SDK** 可在 x64 开发者 PowerShell 中运行核心测试。

```powershell
cmake -S . -B build/core -A x64 -DVDJ_BUILD_PLUGIN=OFF -DBUILD_TESTING=ON
cmake --build build/core --config Release
ctest --test-dir build/core -C Release --output-on-failure
```

**插件与测试宿主** 直接使用 [官方 SDK v8](https://virtualdj.com/wiki/Developers.html) 的头文件。插件目标开启且缺少头文件时，CMake 将给出放置路径。

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\packaging\get_sdk.ps1
cmake -S . -B build/release -A x64 -DVDJ_BUILD_PLUGIN=ON -DBUILD_TESTING=ON
cmake --build build/release --config Release
ctest --test-dir build/release -C Release --output-on-failure
dumpbin /exports /dependents build\release\Release\VdjGameBridge.dll
```

核心测试覆盖 INI 与写入回滚、UTF-8、JSON、UDP、日志轮转、互斥、正常退出、超时强杀、宿主崩溃时的进程树和端口回收、连续失败退避。SDK 测试通过 `LoadLibraryW` 加载真实 DLL 并实现宿主回调，测试状态、反向命令、设置窗口、热重启和回滚。发现 Python 3.9+ 时还会运行标准库后端测试。也可以单独运行 `python mock_backend/server.py` 和 `python tests/mock_test.py`。

## 运行边界与排查

- 插件按 `OnLoad` / `Release` 管理资源。每个登录会话只允许一个活动桥接实例。后台线程串行调用宿主 SDK。若另一实例已占用锁，新增实例不会启动第二套服务。
- 创建后端时先用 [进程创建属性](https://learn.microsoft.com/windows/win32/api/processthreadsapi/nf-processthreadsapi-updateprocthreadattribute) 绑定外层 Job，挂起状态下再为本次启动绑定独立 [Job Object](https://learn.microsoft.com/windows/win32/procthread/job-objects)，成功后才恢复执行。宿主崩溃时由 Windows 回收进程树。PyInstaller 单文件模式下通常可看到相互关联的启动进程和工作进程。
- 异常退出按 250、500、1000、2000 ms 退避，10 秒内累计 5 次失败会暂停自动重启。正常返回 0 不自动重启。设置页检查启动初期进程是否存活，游戏是否已就绪应再由游戏端确认。
- 页面无数据时检查端口、后端 PID 和日志。若安装目录错误，可运行 `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\packaging\deploy.ps1 -Action Locate`。反向监听端口冲突时仍保留状态推送。
- 字符串字段采用单次 `get_text` 批查询，分隔符为 `|||`。字段含该分隔符、UTF-8 无效或查询结果过长时跳过该次推送，避免错位显示。
