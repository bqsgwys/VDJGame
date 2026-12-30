# VDJGame 复现与验收清单

本页供接手仓库的开发者或自动化代理使用。目标是从 Git 跟踪的文件构建、运行并验证同一套功能。构建时间、编译器版本和 ZIP 元数据可能影响二进制哈希。原始分发包的哈希只用于核对原件。

## 1. 确认源码与平台

已有工作副本时在仓库根运行 `git status --short --branch` 和 `git rev-parse HEAD`，保护本地改动。全新目录用以下命令。

~~~sh
git clone git@git.tsinghua.edu.cn:JiSeDai/vdjgame.git VDJGame
cd VDJGame
git rev-parse HEAD
~~~

跨机复现时记录并使用同一提交。在新克隆中执行 `git switch --detach <完整提交号>`。需要清华 Git 读取权限。无需取得原电脑的配置、凭据、日志或游戏存档。文档文件名区分大小写，入口为 [README.md](README.md)、[Design.md](Design.md)、[VdjArcadeCore/README.md](VdjArcadeCore/README.md)。

| 验收范围 | 准备 | 入口 |
| --- | --- | --- |
| 服务端和静态页面 | Go 1.22+，首次下载 Go 模块时可联网 | 下方第 2 节 |
| 四端 UI | 本机可执行后端、Chrome、Node.js 与 npm | 下方第 3 节 |
| DLL 和整合版 | Windows x64、C++20 MSVC、Windows SDK、CMake 3.21+、Go、官方 SDK v8 | 下方第 4 节 |
| Python 验证版 | 上述插件工具、x64 Python 3.9+、PyInstaller 6.x | [原版构建](README.md#构建与验证) |
| 现场验证 | 已安装的 VirtualDJ 8 x64、OBS WebSocket v5、VJ 输入和手机 | 下方第 5 节 |

已验证的 Windows 开发环境包含 Go 1.27.5、Visual Studio Build Tools 2026、Windows SDK 10.0.26100、CMake 4.3.1、Node 24.15.0、playwright-core 1.66.1。先检查 `go version`、`go env GOHOSTOS GOHOSTARCH`。Go 和 Node 都无需随整合包安装到演出机。

## 2. 构建服务和运行测试

从根目录选择当前环境对应的一组命令。Go 模块位于 `VdjArcadeCore`。Linux 或 macOS 的开发机可用以下命令独立运行前端与业务测试。

~~~sh
sh VdjArcadeCore/scripts/build.sh native
sh VdjArcadeCore/scripts/build.sh windows-amd64
~~~

第一条生成 `VdjArcadeCore/dist/native/game_server`，第二条生成 `VdjArcadeCore/dist/windows-amd64/game_server.exe`。两个命令都先在构建机进行模块验证、测试和 `go vet`。交叉编译只切换最后的构建目标。其他目标及回环预演见[跨平台构建](VdjArcadeCore/README.md#跨平台构建)。可用 `go version -m <程序路径>` 确认 GOOS、GOARCH 和 CGO_ENABLED。

Windows x64 的 PowerShell 入口如下。

~~~powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\VdjArcadeCore\scripts\build_windows.ps1
~~~

产物为 `VdjArcadeCore\dist\game_server.exe`。若要排除测试缓存，下面的命令可在任意已配置好原生 Go 的终端独立执行。先在新终端确认 `go env GOOS GOARCH` 与 `go env GOHOSTOS GOHOSTARCH` 一致。

~~~sh
cd VdjArcadeCore
go mod download
go mod verify
go test -count=1 -v ./...
go vet ./...
cd ..
~~~

验收时检查 `cmd/game_server` 和各个 `internal` 包通过，`web` 只有嵌入资源。`scripts/firewall_windows_test.go` 只在 Windows 执行，它以替身命令验证批处理参数。OBS 和 VDJ 使用模拟服务、临时数据与回环端口。出现 `exec format error` 时首先检查是否把交叉编译变量导出到了测试环境。

## 3. 四端浏览器验收

在 `VdjArcadeCore` 下运行 `node tests/aniso_match.mjs` 和 `node tests/aniso_games.mjs` 检查星糖系列规则。依照[四端浏览器验收](VdjArcadeCore/README.md#四端浏览器验收)安装固定版本测试依赖并设置 `NODE_PATH`，执行 `node tests/browser.cjs`。已有自定义产物时传入本机程序路径。测试自动分配端口、启动服务、注入模拟曲目、验证四款星糖游戏、执行双人联调和 15 秒连点游戏并关闭测试进程。通过标志为 `Browser acceptance passed` 和小于 1000 ms 的退出时间。截图位于 `VdjArcadeCore/tmp/`。

## 4. Windows 插件与整合包

先退出 VirtualDJ，避免插件单实例锁干扰。安装 Visual Studio 的 C++ 桌面开发、CMake 工具和 Windows SDK。首次构建会下载并校验官方头文件，也可按照 [SDK 说明](third_party/vdj_sdk/README.md) 离线放置。回到仓库根目录后执行以下 PowerShell 命令。

~~~powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\packaging\pack_release.ps1 -Arcade
if ($LASTEXITCODE -ne 0) { throw 'Arcade build failed' }
Get-FileHash -Algorithm SHA256 .\dist\VdjGameBridge_Arcade.zip
~~~

- 脚本运行 Go 测试与编译、CMake 构建、CTest、DLL 架构与导出检查、真实 DLL 和 Go 后端的设置对接测试，以及隔离的安装升级与卸载测试。可选 Python 解释器会影响 CTest 数量，以零失败为准。
- 应看到 `Arcade GUI, local OBS metadata, restart, config conflict and rollback passed.`、`Installer and uninstaller passed.` 和 `Ready`。解压后的 `backend` 包含 Go 程序、干净模板和外部示例。两个防火墙脚本位于解压包根目录。
- 排查单一问题时，按 [README 的 CMake 命令](README.md#构建与验证) 运行插件测试。已编译的 DLL 与服务可单独用 `.\build\release\tests\Release\plugin_tests.exe (Resolve-Path .\build\release\Release\VdjGameBridge.dll).Path (Resolve-Path .\VdjArcadeCore\dist\game_server.exe).Path --arcade` 联测。
- 不带 `-Arcade` 的默认命令生成 Python 验证版，使用 TCP 19529。Go 互动版默认使用 8080。`-BackendDir` 用于自备后端。Windows 以外的开发机需要在 Windows 上完成 DLL 构建与实际宿主验收。

## 5. 现场验收与交接

按 [首次部署](VdjArcadeCore/README.md#首次部署) 搭建受控测试环境。自动化回归无需更新正式演出环境或更改防火墙。

1. 在安装目录已确认、VirtualDJ 已退出时安装。启动后检查 `http://127.0.0.1:8080/api/games` 和 `/admin`。从当前源码构建的干净整合包预期有 `diag_arcade`、`sample_tap`、`aniso_match`、`aniso_snake`、`aniso_blocks`、`aniso_klotski` 六个游戏，无告警。
2. 场控查看 VDJ 心跳。先用 Mock 模式测试，两台手机分别打开 `/play/p1`、`/play/p2`。检查单人观战隔离、双人准备、断线接管和结算。
3. 配好 OBS 单场景后分别验证先开 OBS、后开 OBS。确认在线大屏不会因 OBS 重连被刷新，手动刷新可用。检查 VJ 槽位变化和待机恢复。
4. 在插件齿轮修改测试设置并保存，确认 PID 和服务状态更新。使用原配置恢复后退出 VirtualDJ，检查子进程退出、端口释放和持久化。故障回滚优先使用步骤 4 的隔离测试。
5. 交接时记录提交号、构建机和目标架构、命令、实际通过项、跳过项及原因。区分编译通过、模拟服务通过和现场设备通过。发布前运行 `git diff --check` 及 `git status --short`，排除本机配置、日志、密钥和运行状态。
