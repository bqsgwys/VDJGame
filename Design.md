# VDJGame 设计与复现边界

[从零构建](README.md#从新机器复现) · [验收清单](AGENT.md) · [游戏包 SDK](VdjArcadeCore/README.md)

## 组件和平台

~~~text
VirtualDJ 8 x64
  └─ VdjGameBridge.dll   ── 启停、重启、监控 ──► game_server.exe
          │                                       │
          ├─ 曲目、心跳、关闭 ── UDP 19527 ──────►│
          ◄─ VDJScript ──────── UDP 19528 ────────┤
                                                  ├─ HTTP + WebSocket 8080 ── 控台、P1、P2、透明大屏
                                                  ├─ OBS WebSocket v5 ──────── 场景来源、滤镜、浏览器源
                                                  └─ show_state.json、records.json
~~~

| 部分 | 所在目录 | 运行或编译边界 |
| --- | --- | --- |
| 插件、生命周期、进程和设置 | [src/core](src/core)、[src/plugin](src/plugin) | Windows x64，C++20 MSVC、Windows SDK、官方 VDJ SDK v8，Release 静态 CRT |
| Go 入口和服务模块 | [cmd/game_server](VdjArcadeCore/cmd/game_server)、[internal](VdjArcadeCore/internal) | 纯 Go，关闭 CGO，可编译 Linux、macOS、Windows 的本机程序或异平台程序 |
| 页面与内置游戏 | [web](VdjArcadeCore/web) | Go embed 打入程序，浏览器无需 Node 运行时 |
| 外部双页游戏 | [sample_tap](VdjArcadeCore/custom/game/sample_tap) | 同级 `custom/game/<id>`，控台重载，无需编译 Go |
| 安装器与整合包 | [packaging](packaging) | Windows PowerShell 和批处理，安装及升级在 VirtualDJ 关闭时执行 |
| 独立验证后端 | [mock_backend](mock_backend) | Python 版单独打包，监视端口 19529，不与 Go 服务同时占用同一状态端口 |

**复现顺序** 从 [README](README.md) 克隆仓库，在开发机先跑 [Go 与浏览器测试](VdjArcadeCore/README.md#跨平台构建)。在 Linux 或 macOS 上执行 `sh VdjArcadeCore/scripts/build.sh windows-amd64` 可产出 Windows 后端。完整发布在 Windows x64 的同一提交执行 `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\packaging\pack_release.ps1 -Arcade`，最后按 [AGENT.md](AGENT.md) 验证真实宿主。Go 的交叉编译不覆盖 Windows 插件、安装器或 OBS 的现场合成。

## 启动、热重启与关闭

1. SDK 从 `Plugins64\AutoStart` 加载 DLL。插件按登录会话获取单实例锁，读取 DLL 同目录的 `VdjGameBridge.ini`。程序路径和工作目录相对于 DLL 解析。默认受管程序是 `backend\game_server.exe`。
2. 插件创建受 Job Object 管理的进程，工作线程读取曲目状态，按变化或心跳推送。接收反向命令的线程与状态查询串行使用宿主回调。UI 与重启等待分离，避免在音频路径等待子进程。
3. Go 按自身可执行文件目录读取 `config.json`，缺失字段使用 [默认值](VdjArcadeCore/config.example.json)。它扫描内置和外部游戏，载入演出状态与纪录，然后监听 HTTP 和 UDP。OBS 连接在后台重试。仅开发网页时，使用[本机预演](VdjArcadeCore/README.md#linux-与-macos)的独立端口和 Mock 输入。
4. “保存并重启后端”收集两页输入，检查端口和文件冲突，保存 INI 与相应的 Go 配置。插件在工作线程停止旧服务并启动新服务。启动检查失败时尝试回滚配置并重新启动旧服务。检查新 PID 之外还应请求 `/api/games`，确认服务就绪。“仅重启后端”只读取已生效配置。
5. 正常关闭时插件先停止状态推送，再发送 `vdj_shutdown`。Go 也响应 SIGINT 和 SIGTERM。服务取消补间、关闭监听，尽力在 300 ms 内还原 OBS，并行保存状态，清理预算 880 ms。默认插件宽限期 1500 ms。异常退出受退避和重启次数限制。

## 配置归属

| 文件 | 读写方 | 复现时怎样处理 |
| --- | --- | --- |
| `VdjGameBridge.ini` | 插件 | 从 [模板](packaging/VdjGameBridge.ini.template) 开始。启用反向命令时推送和指令端口须不同 |
| `backend/config.json` | Go 启动时读取，插件设置页可更新 | 使用 `config.example.json` 初始化。端口变更要同时匹配 INI，互动版设置页会同步 UDP 端口 |
| OBS 的 `plugin_config/obs-websocket/config.json` | Go 连接时按需只读 | Windows 默认路径位于 `%APPDATA%\obs-studio`。只向本机回环端点使用本机认证。手动地址或手填密码使用独立配置 |
| OBS 保存的场景集合 | 插件“从 OBS 读取” | 只读来源快照及可选模糊滤镜。运行时通过 WebSocket 按输入类型选择节目场景中的来源 |
| `show_state.json` 与 `records.json` | Go 的 [store](VdjArcadeCore/internal/store) | 同目录临时写入、同步、关闭再重命名。保留现场文件，复现测试使用独立目录 |

使用自动认证不向控制页或游戏下发 OBS 密码。手工输入的访问码和 OBS 密码会保存在本地配置。不要把实机配置、场景集合或日志加入分发包。默认监听所有网卡、访问码为空，现场只用可信隔离网络。演出机的 TCP 放行脚本独立运行，卸载时按需清理同名规则。

## 房间与页面

[Hub](VdjArcadeCore/internal/hub) 串行处理角色所有权、状态转换和仲裁。每个连接有独立的有界发送队列。页面通过 `/ws?role=admin|screen|p1|p2` 加入。服务端依据连接角色判断权限，手机上报的来源字段不能改变身份。

| 状态 | 进入条件和关键行为 | 离开条件 |
| --- | --- | --- |
| `STANDBY` | `active_players=[]`，进入时清空准备状态。默认无游戏 iframe，VJ 全屏。场控开启 AUTO 后仅大屏挂载演示，按游戏槽位显示 VJ | 任一手机单人开始、两台手机都准备好或场控开局 |
| `PLAYING` | 单人局仅发起者活跃。场控默认优先在线 P1，可指定 P2。双人局两人活跃。新局分配种子、局号，序号归零 | 单人提交结束、双人 KO 仲裁完成或场控干预 |
| `RESULT` | 保留转播终局。单人只有分数、时间与新纪录，双人有胜者或平局 | 默认 8 秒后回待机，也可直接再开或强制待机 |

- 每个玩家页加载时生成独立的 `page`，自动重连携带原标识和 `resume=1`。服务端逐槽位保存最近一次主动接管的标识，拒绝旧页重连并返回 4001。服务重启后，尚未分配过的槽位允许带标识的页面重连。连接断开后仍保留本局和快照，首次 room_state 中的 resume_snapshot 用于手机恢复。心跳超时只影响在线状态。非活跃手机只能观战，不能上报游戏结果。
- `auto_demo` 是可选的待机标志，仅场控可为声明 `supports_auto` 的游戏开启。演示不分配局号、玩家或纪录，不写入演出配置。开局时替换演示 iframe，使用真人局的种子和快照。
- `snapshot` 表示可独立还原的状态。发送队列按玩家合并尚未发出的连续快照，遇到游戏事件或房间状态切换时保留边界。支持 `score_only=1` 的单人局旁观手机只接收分数变化。大屏、正在参赛的玩家和旧客户端保留完整快照。
- 手机和大屏可以协商逐消息压缩，消息之间不共享压缩字典。服务端在网络层和解压后分别执行 128 KiB 的接收上限，控台连接不启用压缩。
- 服务端在玩家连接的第一条 `room_state` 中声明 `snapshot_window`。单人局手机宿主可在快照信封上附加从 1 开始递增的 `snapshot_seq`。服务端保存快照后向发送者返回同一局号的 `snapshot_ack`，其 `data` 是已接收的序号。普通窗口为 2，另给操作预留 1 个在途位置，满时只保留最新待发快照并传递优先标志。准备、暂停、结算和可靠事件前的快照可直接发送。换局、重连时重新计数，旧客户端、旧服务和双人局不依赖确认消息。
- 手机和大屏通过 `stream=1` 请求扩展，服务端在 `room_state` 中声明 `stream_version: 1`。仅单人快照可使用 VA1 二进制帧。前四字节为 `56 41 01 flags`（十六进制），标志位 0 表示增量、位 1 表示操作优先、位 2 仅由服务端标记 P2。其后依次是局号、快照序号、基准序号、还原后的字节数，均为小端 uint32。局号或序号超范围、内容超过 65535 字节时回退到原有 JSON 信封。
- 完整帧携带 UTF-8 JSON 对象，基准序号等于快照序号。增量帧仅引用同一连接、同一局最近的完整帧。每条指令低 7 位为长度 1 至 127，最高位为 0 时后跟该长度的原始字节，为 1 时后跟小端 uint16 基准偏移。基准满 750 ms 或增量节省不足 10% 时重新发完整帧。服务端校验并还原后保留完整状态，发送线程只向已收到对应基准的大屏转发增量。若大屏晚加入、手机接管或队列合并跳过了基准，则发送完整 JSON，等下一个完整帧恢复增量。
- 服务端按单人局号和连接记录已接受的快照序号，重复或倒退的序号不能替换解码基准或接管进度。合并连续画面时保留操作优先标记。缺少基准时，发给已协商大屏的完整 JSON 信封可携带 `urgent: true`。
- 联动游戏在 VA1 编码前把重复字段打包为数组，浮点数保留三位小数。潮汐战线使用可选的 `ids` 数组，按敌人、掉落物的行序保存稳定整数编号。旧版大屏可忽略该字段。新版大屏收到无编号的旧快照时直接显示对应位置。夜港突围按关卡、波次和敌人编号匹配。贪吃蛇和华容道只在相邻一步之间播放移动动画。
- 支持扩展的手机和大屏每秒发送一次 `net_stats`。服务端按连接身份限频，返回 `net_echo` 供往返测量，只向场控转发本局的白名单字段。首次开局前省略的信封局号按 0 处理。样本不持久化，也不参与判定。游戏 iframe 只通过 SDK 报告绘制频率和读取建议发送间隔。
- 游戏规则在手机本地运行。服务端中继 `snapshot` 和双人的 `attack`，只接受当前 `claim_seq` 的第一次有效抢点，再广播递增的 `seq_spawn`。双人首个 KO 后默认等 200 ms，窗口内双 KO 判平局。单人纪录按得分优先，同分取更长存活时间。
- `/admin` 使用内容驱动的 DJ、公告和曲目设置。手动标题为空即恢复自动曲目。显示要求槽位和内容同时存在，`data-custom="true"` 交给游戏自绘。手机的非活跃 iframe 保持 `about:blank`。
- `vdj_track.effective_track.song_seq` 由服务端在有效曲目变化时递增，重启后重新计数。歌名、歌手或两次都有值的文件路径发生变化时视为换歌。空标题统一视为自由练习。星轨速递快照在 `songKey` 中保存该序号，旧服务按歌名和歌手区分。大屏和接管手机忽略其他曲目的进行中快照，兼容未带标识的旧快照，并保留已经结束的成绩。
- 游戏页与壳子由 [SDK](VdjArcadeCore/web/shared/game_sdk.js) 和 [父页适配器](VdjArcadeCore/web/shared/frame_host.js) 通过 `postMessage` 交互。iframe 仅允许脚本，壳子校验来源窗口和隔离源。目录扫描拒绝非法 ID、越界路径和链接，坏包进入 `warnings`。重载时广播新目录，下一次挂载使用新版本 URL。

## OBS 与大屏

`/screen` 是 1920 × 1080 的透明网页。`ResizeObserver` 和 `MutationObserver` 触发槽位测量，按动画帧合并。`data-slot="vj"` 产生的逻辑矩形通过 `vj_layout` 发送给 Hub。后端去重、夹紧，OBS 客户端在同一场景内按默认 60 Hz、300 ms 做可抢占的 `easeOutCubic` 补间。无槽时恢复全屏。滤镜缺失时仍能用网页遮罩压暗。

OBS 完成 `Identified` 后立即读取节目场景、基础画布和场景项，每 750 ms 复查。按类型绑定唯一浏览器和唯一 Spout / Syphon 输入，匹配不唯一时暂停控制。按基础画布等比居中映射逻辑槽位，校正层级、可见性和变换，回读一致后报告 `synced`。发现或替换来源后，仅在启用自动刷新且没有在线 `screen` 时发送 `refreshnocache`。已打开的普通浏览器预览同样计入在线大屏。

## 复现失败时从哪里检查

| 现象 | 首先核实 |
| --- | --- |
| 找不到 Go 模块 | 当前目录应为 `VdjArcadeCore`，执行 `go env GOMOD` 和 `go mod verify` |
| 系统拒绝执行测试程序 | 对照 `go env GOOS GOARCH GOHOSTOS GOHOSTARCH`，只在本机目标运行测试。检查临时目录是否允许执行 |
| CMake 拒绝平台或缺少头文件 | 在 Windows 选择 MSVC x64，按照 [SDK 获取方法](third_party/vdj_sdk/README.md) 准备头文件，重新配置 |
| 可执行文件可运行但只有一个游戏 | 外部目录必须在程序旁；检查 `/api/games` 的 `warnings` 和 `custom/game/sample_tap` |
| VDJ 在线灯不亮 | 检查实际安装目录、插件 PID、配置两端的回环 UDP 端口和是否还有另一实例 |
| OBS 在线但大屏空白 | 确认浏览器源地址和名字、是否有另一个预览页，再从控台手动刷新，检查 `vj_layout` |
| 本机可用、手机不可达 | 查监听地址、主机热点 IP、网络隔离和 TCP 入站规则。回环预演配置只供本机使用 |

验收命令及实际设备边界见 [AGENT.md](AGENT.md)。[原验证包记录](docs/verification.md) 使用 Python 监视页，对应 TCP 19529。
