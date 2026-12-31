# VdjArcadeCore

Go 单文件互动游戏服务，可在 Linux、macOS 和 Windows 上开发。VirtualDJ 提供曲目状态，OBS 合成大屏，手机计算游戏，Go 负责房间、中继、结算和设备协调。内置的 `diag_arcade` 可独立运行。从当前源码构建时会另带星糖系列和 `sample_tap` 外部单人游戏。

如果在非 Windows 机器开发，从[跨平台构建](#跨平台构建)开始。下文的首次部署适用于 Windows x64 演出电脑。

## 首次部署

1. 完整解压 [Windows 整合包](https://github.com/bqsgwys/VDJGame/releases/latest/download/VdjGameBridge-Arcade-Spout-win-x64.zip)，退出 VirtualDJ，双击 `install.bat`。若使用自定义目录，可运行 `install.bat -HomeFolder "D:\VirtualDJ"`。指定包含 `Plugins64` 的数据目录。程序本体可以位于 `D:\Program Files\VirtualDJ`。安装目录下的 `Plugins64\AutoStart\backend` 是下文的服务目录。
2. 检查已安装的 `backend\config.json`。默认 `http.listen` 是 `0.0.0.0:8080`，`admin_pin`、`p1_key`、`p2_key` 都为空。**请只使用可信的专用热点。** 能连到该端口的人默认可以接管玩家、改演出信息或发送 VDJScript。建议为三个角色分别设置访问码。页面会弹出输入框，可直接收藏不含口令的地址。HTTP 为明文，请勿映射至公网。只在电脑预演时可将监听地址改为 `127.0.0.1:8080`。
3. 手机首次接入前，在解压目录右键 **以管理员身份运行 `allow_firewall.bat`**，放行专用与公用网络入站 TCP 8080。VDJ 静默启动时可能没有系统询问弹窗。脚本先删除同名规则再添加，可重复执行。使用自定端口时，在管理员终端执行 `allow_firewall.bat 9000`，同时更新 HTTP 监听和全部访问地址。停用时运行 `remove_firewall.bat` 或 `remove_firewall.bat 9000`。安装与卸载脚本均不改防火墙。规则按端口生效，其他占用该端口的程序也会受影响。
4. 依照下一节配置 OBS。场景、浏览器源和视频输入均可任意命名。启动 VirtualDJ 和 OBS，先后顺序不限。仅测试控台和手机时可关闭 OBS。
5. 电脑开启 Windows 移动热点，两台手机和场控手机加入。热点主机地址通常为 `192.168.137.1`，实际以 `ipconfig` 中热点网卡的 IPv4 地址为准。将下表前三个地址分别添加到对应手机主屏幕，演出时保持页面在前台并关闭自动锁屏。

| 设备 | 示例地址 | 用途 |
| --- | --- | --- |
| 场控 | `http://192.168.137.1:8080/admin` | 选择游戏、开局、待机和演出信息 |
| 1 号手机 | `http://192.168.137.1:8080/play/p1` | 固定 P1，打开新页面即可接管 |
| 2 号手机 | `http://192.168.137.1:8080/play/p2` | 固定 P2，可单独发起单人局 |
| 本机 OBS | `http://127.0.0.1:8080/screen` | 透明大屏，无交互控件 |
| 本机浏览器 | `http://127.0.0.1:8080/api/games` | 游戏目录与告警，便于排错 |

### OBS 单场景

- 在当前节目场景的顶层放一个浏览器源和一个视频输入。Windows 用 Spout2 Capture 接收 VirtualDJ，macOS 用 OBS 自带的 Syphon Client 接收 [VDJSyphon](../docs/macos.md) 或 vdjsyphon4arm。服务按 OBS 的输入类型识别，忽略旧配置中的 `scene_name`、`source_name` 和 `screen_source_name`。来源缺失或不唯一时暂停控制，恢复唯一后自动接管。请勿放入组或嵌套场景。
- 浏览器源打开上表的本机 `/screen` 网址，保持透明，建议关闭“不可见时关闭源”。服务会让它铺满画布并置于视频输入上方。浏览器宽高比与基础画布不同时会自动更新视口尺寸，保留网址和 CSS。视频输入可加名为 `GameBlur` 的模糊滤镜，初始关闭。
- 在 OBS 的 WebSocket 服务器设置启用 v5。默认 `obs.use_local_config=true`、`obs.url=ws://127.0.0.1:4455`、`obs.password` 为空。三项同时满足时，每次连接都读取 `obs-studio/plugin_config/obs-websocket/config.json` 中的端口及认证。Windows 从 `%APPDATA%` 目录读取，macOS 从 `~/Library/Application Support` 读取。凭据只在本机 Go 进程内用于回环连接，不回填到表单、配置、日志或网页。
- 便携版、命令行覆盖或自定义 OBS 地址请取消“自动读本机端口和认证”，手填地址与认证。手填的内容会保存到游戏配置文件，请妥善保管。使用其他地址或已手填密码时，服务不会把本机 OBS 凭据传给该地址。代码直连 OBS，不读取系统代理。缺少滤镜时照常运行，要求模糊的区域会用网页遮罩补暗。
- 服务每 750 ms 读取当前节目场景、基础画布、来源变换和可见性，仅修正偏差。改名、重建来源、切换场景或改变分辨率后会重新识别。控台的 OBS 指示灯在回读确认对齐后点亮。Windows 齿轮中的“从 OBS 读取”仅用于查看上次保存的快照、启用本机认证和导入可选滤镜。
- 首次识别和重新绑定时，如果 `auto_refresh_screen` 开启且没有在线的 `screen` 连接，服务自动刷新浏览器源。已连接的普通预览页也计入在线大屏。需要强制刷新时在“调试与维护”点“手动刷新 OBS 大屏源”。
- 游戏使用 1920 × 1080 逻辑坐标，服务按实际基础画布等比居中换算，与编码输出分辨率无关。槽位变化时默认用 300 ms、60 Hz 的 `easeOutCubic` 补间，允许中途切换。待机或正常退出时恢复全画布视频。停用自动控制可将 `obs.enabled` 设为 `false` 并重启后端。

### 与 VdjGameBridge 整合

若已有插件，也可将独立构建的 `dist` 目录内容放进 `Plugins64\AutoStart\backend\`。请先退出 VirtualDJ，备份已有配置和游戏。使用本仓库安装脚本的机器建议用整合包升级，保持安装清单与文件一致。升级保留修改过的 INI 和 `config.json`，卸载会将修改过的配置备份为带时间戳的 `.bak`。用户新增的游戏、演出信息和纪录保留。

在 VirtualDJ 的 **Master 效果列表 → AutoStart → VdjGameBridge 齿轮** 查看设置。程序为 `backend\game_server.exe`，工作目录为 `backend`，启用自动启动和隐藏窗口，退出等待 1500 ms。点“游戏服务设置”可调整手机监听地址、场控和玩家口令、OBS 及开局和超时选项。“保存并重启后端”一并应用两页输入，UDP 端口从桥接页同步。检测到新服务启动失败会尝试恢复两份文件与原服务。高级选项手动编辑 `config.json` 后可点“仅重启后端”。切换游戏、热重载和发布演出信息都不需要重启服务。

| 方向 | 端口与内容 |
| --- | --- |
| 插件 → Go | 回环 UDP 19527，UTF-8 `track_state` 及 `vdj_shutdown` |
| Go → 插件 | 回环 UDP 19528，`{"cmd":"..."}`，含 JSON 包装最多 512 字节 |
| 手机或 OBS → Go | HTTP 和 WebSocket 共用 TCP 8080 |

`track_state` 包含 `deck, playing, position, title, artist, bpm, elapsed, remain, filepath, ts_ms`。BPM 支持数字和字符串，解析失败使用 120。状态可能含本机曲目路径。接收 VDJScript 需在插件内启用反向控制，指令可能出声，演出前单独测试。每次 KO 及刷新纪录时分别使用 `vdj_hooks.on_ko_cmd` 和 `vdj_hooks.on_record_cmd`，空字段回退到 `vdj` 下对应配置。两级都为空时不发指令。

收到关闭包、SIGINT 或 SIGTERM 后停止监听，取消补间，并行尝试恢复全屏、关闭滤镜和落盘。OBS 恢复最多等 300 ms，进程清理预算 880 ms，为插件的 1500 ms 关闭窗口留有余量。排查自启问题可查 `%LOCALAPPDATA%\VdjGameBridge\logs\backend.log` 和 `bridge.log`。如单独双击 EXE 排错，先停用插件管理的后端，以免端口冲突。

## 演出与房间

![双人联调与 VJ 预览底图](docs/dual.png)

[手机控台](docs/admin-mobile.png) · [桌面控台](docs/admin-desktop.png) · [单人游戏转播](docs/external.png) · [空闲手机观战](docs/spectator.png)

手机控台默认单列，宽屏从 800 px 起双列。顶部从左至右显示 VDJ、OBS、P1、P2。绿色表示在线。局势区按当前游戏能力启用 1P / 2P 按钮，可指定 1P 槽位。切换游戏会回到待机，强制开局会重置当前局。调试区默认收起，角标显示有问题的游戏包数量。里面还可查看 `vj_layout`、注入 Mock 曲目、发送测试指令、模拟 VJ 底图、刷新 OBS 和清纪录。真实 UDP 到来会取代 Mock 输入。

编辑本场名单后，点 DJ 标签即可切换名字和副标题。发布公告或手填歌曲后立即同步。清空手动歌名即完全恢复自动跟随，歌手和 BPM 一并恢复。DJ、歌牌和公告都根据槽位与内容自动显隐。**脱机预览底图只用于调试，演出前关闭。**

- `STANDBY` 下无活跃玩家。手机可直接开单人局，另一台在线或已准备都不会阻塞。手机双人开局需要两人在线且均点“准备”，再次点击取消。`room.allow_player_start=false` 可将开局权收归场控。
- `PLAYING` 下场控自动单人优先 P1，只有 P2 在线时选 P2。手机启动则由发起者参战。双人局固定为 P1 和 P2。空闲手机仅显示参战者分数与歌牌。服务端只处理活跃玩家的游戏消息，初始 `claim_seq=0`，共享种子为 uint32。
- P1、P2 独立接管。最后主动打开或刷新该槽位并成功验证的页面获得控制权。每次加载都会生成新的页面标识，自动重连只能恢复原有控制权。旧页即使断网时错过接管通知，重连也会收到 4001 并停止重试。
- 玩家不操作或掉线时保留本局及最后一次确认的快照。心跳超时只清理失联连接并更新在线状态，不判负、不结算、不触发 KO。场控可随时回到待机。游戏自身的倒计时和正常结算规则仍然生效。
- `RESULT` 保留大屏终局画面。单人只显示分数、存活时间和新纪录。双人首个 KO 后等待 200 ms，窗口内双方均 KO 判平局，否则另一方获胜。默认 8000 ms 后卸载游戏，清准备状态，恢复待机全屏和默认槽位。
- 配置、`show_state.json` 与 `records.json` 均相对 EXE。配置缺失时使用 [默认模板](config.example.json)。后两者以同目录临时文件写入、同步、关闭和重命名保存。每个游戏按单人最高分留纪录，同分取更长存活时间。纪录跨重启保留，下一场前由场控确认清除。未结算的对局和页面控制权只保留到服务重启。

单独打开 [大屏视觉预览](http://127.0.0.1:8080/screen?demo=1) 可以查看示例歌牌、公告和底图。此页不连接房间。OBS 正式浏览器源请使用不带参数的 `/screen`，并关闭控台里的脱机预览底图。

## 星糖系列

在控台选择游戏，从 P1 或 P2 点「单人开始」。另一台手机只观战。大屏左侧显示比赛、曲目、DJ 和北京时间，右侧保留透明 VJ 区。单独打开 `/custom/game/<id>/screen.html` 可看自动演示，演示不会向房间提交分数。

**大屏 AUTO**　在 `/admin` 的「局势控制」中，待机时选好游戏，点「AUTO 开启大屏演示」。七款 ANISO 游戏均可直接在正式 `/screen` 上演示，保留现场歌牌、公告和透明 VJ 区。演示不占手机、不计入今夜纪录。再次点击可停止。真人开局会立即接管，切换游戏、强制待机、待机热重载或服务重启也会退出演示。

**版本兼容**　只更新七个游戏目录，旧服务仍可手动开局。要使用控台 AUTO，需同时更新游戏和服务程序，并刷新控台与大屏。新服务加载旧游戏时会隐藏 AUTO 按钮。连消、贪吃蛇和落块共用六色角色糖，贪吃蛇和落块的黄色糖右下角有金星标记。

| 游戏 | 手机操作 | 结算 |
| --- | --- | --- |
| 星糖连消 `aniso_match` | 滑动换糖，双击特殊糖引爆 | 点「结束结算」后等本次连锁结束 |
| 星糖贪吃蛇 `aniso_snake` | 滑动或按方向键转弯，不能直接掉头 | 普通糖 10 分，每第五颗金星 50 分。撞墙、撞身或填满棋盘自动结算 |
| 星糖落块 `aniso_blocks` | 点按旋转，横滑平移，下滑直落。可长按左右和下移键，虚线框标记落点 | 每块 5 分，一次消除 n 行加 100 × n² 分。同一批消行中的金星清除所在列，每列另加 30 分。新块无处放置时结算 |
| 星糖华容道 `aniso_klotski` | 拖动角色，为米歇尔让路。可撤销最近 256 步或重新开始 | 底部中央为出口。每移动一格算一步，通关得 10000 分减去步数 × 10，最低 1000 分。提前结束按主块下移的行数每行 100 分 |
| 潮汐战线 `aniso_tide` | 方向键移动，按住射击 J，蓄满后按 K 爆发，C 切换认知滤网 | 击破敌人加分，失去全部生命后复活，手动结束结算 |
| 夜港突围 `aniso_edge` | 左右移动，空格双跳，J 轻斩，K 重斩，下加重斩挑飞，L 闪避，U 拔刀，I 大招 | 连击和击破敌人加分，循环闯关，手动结束结算 |
| 星轨速递 `aniso_orbit` | 点上轨 D 或下轨 J，长尾按住，两轨可同时按，T 对拍 | 跟随当前曲目 BPM，按判定和连击计分，换曲重新计分，手动结束结算 |

联动版三款游戏建议横屏游玩，手机上直接点按画面旁的按钮即可。开局后按 P 可暂停或继续。星轨速递在没有曲目时可用加减键调速。服务沿用现有的 VirtualDJ 曲目信息，无需另开联动版程序。

星轨速递在等待开始或暂停时也会同步换歌，清空旧歌的分数、连击和谱面。同一首歌调速、暂停播放或继续播放会保留进度。只更新游戏包时按歌名和歌手识别换歌。同步更新后端后，还能区分同名同歌手的不同文件（需提供文件路径），并识别断线期间切走又切回的曲目。

贪吃蛇和落块等第一次操作或点「开始」才移动，切到后台或重新接管时暂停，点「继续」恢复。贪吃蛇、落块和华容道都可提前结束。华容道采用传统「横刀立马」布局，无解题提示。棋盘和 10 张棋块图沿用 [BanGKlotski](https://github.com/fflow2023/BanGKlotski) 的原图与初始位置，角色及相关素材版权归 BUSHIROAD 旗下 BanG Dream! 企划所有。

**热更新请一并复制七个 `aniso_*` 目录**到 `backend/custom/game/`，然后在控台点「热重载外部游戏」。这些游戏复用同级 `aniso_match` 的画面组件、样式和素材，请保持目录名不变。更新文件清单见 `scripts/game_files.txt`。

## 外部双页游戏包（纯 1P / 1P~2P）与 `data-slot` 占位开发指南

### 1. 从范例建立目录

纯单人复制 [sample_tap](custom/game/sample_tap)，双模式参考 [diag_arcade](web/games/diag_arcade)。只需发布静态文件，无需编译 Go。

~~~text
backend/
  game_server.exe
  config.json
  custom/
    game/
      my_game/
        game.json
        screen.html
        play.html
        assets/
    web/                 可选，按 web/ 下相同的路径覆盖壳子
~~~

~~~json
{
  "id": "my_game",
  "name": "我的游戏",
  "version": "1.0.0",
  "description": "点按得分，结束时提交分数",
  "supported_modes": ["1p"],
  "preferred_orientation": "portrait",
  "screen_page": "screen.html",
  "play_page": "play.html",
  "vdj_hooks": { "on_ko_cmd": "", "on_record_cmd": "" }
}
~~~

- `id` 必须与一级目录名相同，只能使用小写 ASCII 字母、数字、下划线、短横线。`name` 不可空。有效的外部同 ID 游戏优先于内置版本，移出目录并重载即可回退。
- `supported_modes` 缺失或为空时默认 `["1p"]`。双模式写 `["1p","2p"]`，也可仅写 `["2p"]`。`preferred_orientation` 可选 `portrait`、`landscape`、`any`，仅为元数据，游戏页自行适配横竖屏。
- 支持独立演示的大屏页可在清单声明 `"supports_auto": true`，默认关闭。收到 `onStart` 的 `autoDemo === true` 时，房间仍为 `STANDBY`，`activePlayers` 为空。此时只在大屏模拟，保留透明 VJ 槽，`onReset` 时停止计时器。正常对局没有此标志，不能因手机暂时没有快照而自动演示。
- 页面文件默认 `screen.html` 和 `play.html`，可改用游戏目录内其他相对路径。请用正斜杠，勿放入绝对路径、隐藏文件、符号链接或目录联接。清单使用 UTF-8 JSON，最大 64 KiB。损坏包跳过并进入 `warnings`。
- 在控台点“热重载外部游戏”。`GET /api/games` 返回 `games` 和 `warnings`。每个项目有 `source`、`base_url`、`screen_url`、`play_url`、`revision`。外部资源在 `/custom/game/<id>/`，内置资源在 `/builtin/game/<id>/`，页面和代码使用 `Cache-Control: no-store`。外部游戏 `assets/` 下的 PNG、JPEG 和 WebP 图片可由浏览器私有缓存，每次使用前用 ETag 复验，未变更时返回 304。游戏页 URL 带最新修改时间生成的 `?v=`。进行中的 iframe 保持原局，下一局采用新目录。升级期间不要直接移除正在使用的资源。
- 壳子覆盖遵循 `custom/web/admin/index.html`、`custom/web/shared/...`、`custom/web/games/diag_arcade/...` 等相同路径。壳子与场控具有同源权限，只能安装可信文件。外部包也能声明 VDJScript，部署前请审阅。

### 2. 纯 1P 手机页

游戏在 `sandbox="allow-scripts"` 的 iframe 中运行。不要读取父页面或自行连接房间 WebSocket。两页都先引入 `/shared/game_sdk.js`，注册回调后调用一次 `ready()`。在 `onStart` 后使用准确的槽位和模式。单人局可能由 P2 发起。

~~~html
<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<script src="/shared/game_sdk.js"></script>
<style>
  * { touch-action:none; user-select:none; -webkit-user-select:none; overscroll-behavior:none }
  button { min-height:70px; width:100%; font-size:24px }
</style>
<button id="tap" disabled>加分</button>
<button id="finish" disabled>结束</button>
<script>
const sdk = window.VdjArcade
const tap = document.querySelector('#tap'), end = document.querySelector('#finish')
let score, start
function state() {
  return {score, survived_ms: Math.floor(performance.now() - start)}
}
function publish() {
  tap.textContent = '加分 · ' + score
  sdk.sendSnapshot(state())
}
function stop() { tap.disabled = end.disabled = true }
sdk.onStart(p => {
  score = p.resumeSnapshot?.score ?? 0
  start = performance.now() - (p.elapsed_ms || 0)
  tap.disabled = end.disabled = false
  publish()
})
tap.onclick = () => { score++; publish() }
end.onclick = () => { stop(); sdk.finish({...state(), reason:'done'}) }
sdk.onEnd(stop)
sdk.onReset(stop)
sdk.ready()
</script>
~~~

快照是可独立还原的 JSON 对象。请附上整数 `score`、`survived_ms` 供观战、断线和结算使用，其余字段自行定义。每条 WebSocket 消息上限 128 KiB。棋盘游戏按状态变化发送。普通局域网内，潮汐战线和夜港突围通常每秒同步约 25 至 30 次，星轨速递约 20 次。实际频率取决于手机刷新率和收包确认速度。

网络积压时，发送端和服务端会合并同一玩家还没发出的连续快照。宿主按采集顺序丢弃迟到的旧画面，联动版大屏也会忽略局内时间倒退的运动帧。游戏不能依赖每个中间帧都到达，攻击和结算等必须送达的事件请使用 `game_event`。手机断线后仍从服务端最后确认的完整快照恢复。单人局的旁观手机只订阅分数变化，旧客户端仍可接收完整快照。

手机和大屏支持 WebSocket 逐消息压缩。单人局可协商 VA1 二进制快照，每次增量都直接基于最近的完整帧，跳过中间帧仍可还原。服务端保留完整状态供接管和旧版大屏使用。双人局和旧版服务沿用 JSON。**启用新协议和实时性能面板需要更新后端，并刷新手机、大屏和场控页面。** 只更换游戏包也可使用绘制优化。

操作后可调用 `sdk.sendSnapshot(state, true)` 使用额外的优先发送位置。连续动画可通过 `sdk.sendInterval?.()` 取得建议间隔，未协商时沿用游戏默认值。连续三次出现确认耗时超过 55 毫秒或待发快照被替换时，间隔从 31 毫秒逐级调整到 46、65 毫秒。连续十次低于 30 毫秒后恢复一级。星轨速递按该间隔的 1.45 倍发送，操作可提前触发同步。

联动版三款游戏在大屏上按显示器刷新节奏绘制。潮汐战线使用移动速度，夜港突围复用招式动画，星轨速递使用当前 BPM 和校拍量。大屏根据到包抖动为敌人、镜头等预留 0 至 18 毫秒插值时间，主角和节拍无需等待。手机负责碰撞、判定和得分。暂停、接管和结算时立即显示确认状态。潮汐战线和夜港突围在 185 毫秒、星轨速递在 245 毫秒没有新快照时停止推算，等待手机恢复。

大屏复用弹幕与特效的绘制对象，独立保存手机发来的状态。三款游戏可用 OffscreenCanvas 缓存图层。潮汐战线的大招、复活和预警画面由 Web Worker 离屏绘制，忙时只保留最新绘制请求。浏览器不支持相关接口时自动切回主线程绘制。

场控 `/admin` 的“实时性能”每秒更新。FPS 来自游戏调用 `sdk.presented?.()` 的实际绘制采样，静止棋盘可能显示横线。往返、抖动及积压反映设备与服务端之间的情况。上行与下行按 WebSocket 压缩前的消息字节数统计。画面落后根据大屏收到快照时的局内时间估算，不含 OBS 合成和显示器延迟。增量比例与合并数统计参赛手机最近一轮采样。运行 `node tests/stream.mjs` 可检查二进制还原、操作优先、频率调整、抖动和事件顺序。

在四端测试环境可单独运行以下命令。结果来自同机模拟，现场无线网络、OBS 合成和物理显示延迟需另测。

- `node tests/browser.cjs --profile` 每款游戏采样五秒。`screen.draws` 是每秒重绘次数，`screen.p95gap` 是重绘间隔的第 95 百分位数（毫秒）。`bytes` 和 `idle` 是大屏和旁观手机解压后的快照内容字节数每秒。`phoneUp` 和 `screenDown` 由本机回环代理统计每秒实际传递的 TCP 载荷字节数，包含 WebSocket 帧和心跳。`wsP95` 是手机宿主发送快照至大屏宿主收到快照的第 95 百分位耗时（毫秒）。
- `node tests/browser.cjs --profile --uplink=200` 将手机上行模拟为 200 kbit/s。`behindMs` 是采样结束时手机已提交与大屏已收到的最新快照之间的游戏时间差（毫秒）。
- `node tests/browser.cjs --motion` 在反复启停时记录画布上角色和轨道的实际坐标。`stage.p50` 和 `stage.p95` 统计方向键事件到大屏首次同向位移的毫秒数。`repeats` 是采样中坐标未变的次数。加 `--jitter` 可模拟 12 至 61 毫秒的上行延迟变化，并每 11 个常规快照跳过一个。

### 3. 大屏页与自动槽位

~~~html
<!doctype html>
<meta charset="utf-8">
<script src="/shared/game_sdk.js"></script>
<style>
  body { margin:0; background:transparent; color:white; font:42px system-ui }
  main { display:grid; height:100vh; grid-template-columns:1fr 2fr;
         grid-template-rows:140px 1fr 90px; gap:16px }
  [data-slot=notice] { grid-column:1/-1 }
  output { background:#151824; padding:48px }
</style>
<main>
  <div data-slot="dj" data-variant="badge"></div>
  <div data-slot="track" data-variant="bar" data-align="right"></div>
  <output>0</output>
  <div data-slot="vj" data-fit="inner" data-dim="0.15"></div>
  <div data-slot="notice" data-variant="pill" data-align="center"></div>
</main>
<script>
const sdk = window.VdjArcade
sdk.onPlayerSnapshot((slot, s) => {
  document.querySelector('output').textContent = slot.toUpperCase() + ' · ' + s.score
})
sdk.ready()
</script>
~~~

每种槽位放一个有实际尺寸的元素。布局由普通 CSS 控制。SDK 监听 DOM 变化、属性变化、窗口和槽位尺寸，经动画帧合并、去重后，换算为 1920 × 1080 逻辑坐标。纯 transform 动画中如需要持续跟踪，可在动画帧调用 `syncSlots()`。VJ 区域应保持透明，游戏在该区域画不透明背景会遮住真实视频。

| 槽位 | 属性 | 生效条件 |
| --- | --- | --- |
| `vj` | `data-fit="inner\|outer\|stretch"`、`data-blur`、`data-dim`、`data-visible` | 分别对应等比内接、等比外接、拉伸。默认 inner、false、0、true。dim 范围 0 至 1。缺槽时恢复 1920 × 1080 全屏、可见、无滤镜 |
| `dj` | `data-variant="badge\|bar\|minimal"` | 槽位存在且 DJ 名非空 |
| `track` | `data-variant="card\|bar\|ticker"` | 槽位存在且有效歌名非空，BPM 律动和进度随曲目更新 |
| `notice` | `data-variant="banner\|pill"` | 槽位存在且公告非空 |

后三种可用 `data-align="left|center|right"`。加上 `data-custom="true"` 后该项由游戏页自绘，壳子会隐藏对应浮层。例如自绘曲目时，使用 `sdk.onTrack(t => { box.textContent = t.title?.trim() ? t.title : '' })` 并在标题为空时隐藏装饰。可参考 [极速连点大屏](custom/game/sample_tap/screen.html)。请用 `textContent` 渲染外来文本。

### 4. 双模式扩展与 SDK 速查

把清单改为 `["1p","2p"]`。在 `onStart` 依据 `mode` 和 `activePlayers` 创建一块或两块计分板，以相同 `seed` 初始化可复现的随机过程。只在双人时显示攻击按钮与对方预览，按槽位区分画面。各手机仅提交自己结束时的结果，胜负由服务端判定。抢点玩法将收到的 `seq` 作为下一次 `claimSeq` 参数，不要在手机上提前递增。

| 能力 | 方法与数据 |
| --- | --- |
| 通用 | `ready()`、`getContext()` 返回 `role, gameId, baseUrl, mode, phase, activePlayers, round`。`getTrack()`、`getShowState()` 读取当前数据。`assetUrl("assets/badge.svg")` 解析包内 URL |
| 生命周期 | `onStart(fn)` 收到 `seed, mode, activePlayers, track, showState, records`，另有 `seq, elapsed_ms, resumeSnapshot`。`onEnd(result => ...)` 进入结算，`onReset(fn)` 释放计时器和动画 |
| 内容与事件 | `onTrack(fn)`、`onShowState(fn)`、`onGameEvent(fn)`。`attack` 附来源 `from`。`seq_spawn` 含 `from, seq, x, y`，坐标在 [0,1) 内 |
| 手机 | `sendSnapshot(obj)`、`finish({score, survived_ms, reason})`。可选 `claimSeq(int)`。双人可用 `sendAttack(obj)` 和 `onOpponentSnapshot(fn)` |
| 大屏 | `onPlayerSnapshot((slot,data) => ...)`、`syncSlots()`、`playSfx(name)`。仅大屏播放 `tick`、`attack`、`ko`、`record` 四种合成提示音 |

单独在浏览器打开游戏页 URL 可脱机预览，SDK 默认模拟 P1 和种子 1，`screen.html` 自动识别大屏。使用自定义大屏文件名时可附加 `?role=screen`。脱机状态没有真实对手或 OBS 控制。沙箱中的游戏不能依赖同源存储，需要恢复的局内状态放入快照。SDK 回调注册返回取消订阅函数。

### 5. 接入检查清单

- [ ] 目录与 `id` 一致，清单、双页和资源可访问，热重载后目录无新增告警，修改文件后 `revision` 更新。
- [ ] 两页引入 SDK 并调用 `ready()`，以 `onStart` 开局，以 `onEnd` 和 `onReset` 清理。快照可重绘，可在新手机接管时恢复。
- [ ] 纯 1P 只写自己的输入、快照和结束。分别用 P1 与 P2 开局，确认另一台观战且不能干扰。结算无胜负标签。
- [ ] 双模式再测双方准备、共享种子、对手快照、攻击和抢点去重，验证单方 KO 与双 KO。双人功能不应阻塞单人开局。
- [ ] 大屏测试空内容、无槽、自绘、自动回退和待机还原。在控台检查实测坐标，切换场景来源前确认没有额外的 `/screen` 预览页。

## 消息与维护

壳子连接 `/ws?role=screen|p1|p2|admin`。玩家可加 `key`，场控可加 `pin`。消息包含 `type`、`data`，服务端补充 `from`、毫秒 `ts` 和局号 `round`。壳子为游戏消息带上局号，过期消息被丢弃。游戏包只需使用 SDK。

| 方向 | 消息 |
| --- | --- |
| 服务端 → 各端 | `room_state`、`show_state`、`vdj_track`、`obs_status`、`games_reloaded`、`vj_layout` |
| 大屏 → 服务端 | `vj_layout`，含 `x, y, w, h, fit, blur, dim, visible` |
| 手机 → 服务端 | `player_start_1p`、`player_ready`、`snapshot`、`game_event`。事件 `kind` 可为 `attack`、`claim_seq`、`finish` |
| 场控 → 服务端 | `admin_cmd` 的 `data.action` 为 `select_game`、`start_1p`、`start_2p`、`standby`、`auto_demo`（待机时发送当前 `game_id` 和布尔值 `enabled`）、`reload_games`、`clear_records`、`update_show`、`debug_vj_preview`、`mock_vdj`、`send_vdj`、`refresh_obs_screen` |
| 各端 → 服务端 | `heartbeat`，周期由 `room_state.heartbeat_ms` 给出 |

## 跨平台构建

以下命令从仓库的 `VdjArcadeCore` 目录运行。先安装 [Go 1.22+](https://go.dev/doc/install)。运行时只需编译出的服务程序与需要的外部资源。模块版本由 `go.mod`、`go.sum` 记录。Go 1.24 起会额外使用 [os.OpenInRoot](https://pkg.go.dev/os#OpenInRoot)。首次开发需联网获取 Gorilla WebSocket，也可使用已准备的 Go 模块缓存。

### Linux 与 macOS

~~~sh
go version
go env GOHOSTOS GOHOSTARCH
sh scripts/build.sh native
~~~

脚本先用本机系统与架构执行 `go mod download`、`go mod verify`、`go test ./...` 和 `go vet ./...`，然后关闭 CGO 构建目标程序。它在 `dist/<目标>/` 准备配置模板、默认配置和示例游戏。重复构建保留已有的 `config.json`，会更新示例文件。请将自己的游戏放在独立目录。

**本机预演** 可用以下命令创建临时副本，只监听回环地址，关闭 OBS 控制，避开演出用的 UDP 端口。临时目录可在停服后保留用来检查落盘文件。服务按可执行文件所在目录读取配置，改变终端的当前目录不会改变配置来源。

~~~sh
preview=$(mktemp -d)
cp dist/native/game_server "$preview/"
cp -R dist/native/custom "$preview/"
printf '%s\n' '{"http":{"listen":"127.0.0.1:18080"},"obs":{"enabled":false},"vdj":{"udp_listen":"127.0.0.1:29527","udp_cmd_target":"127.0.0.1:29528"}}' > "$preview/config.json"
echo "$preview"
"$preview/game_server"
~~~

在另一个终端运行 `curl -fsS http://127.0.0.1:18080/api/games`，应列出 `diag_arcade`、`sample_tap` 和七款 ANISO 游戏，`warnings` 为空。在浏览器分别打开 [控台](http://127.0.0.1:18080/admin)、[大屏](http://127.0.0.1:18080/screen)、[P1](http://127.0.0.1:18080/play/p1) 和 [P2](http://127.0.0.1:18080/play/p2)。展开“调试与维护”，注入模拟曲目并勾选预览底图，轮流测试单人和双人开局。按 Ctrl+C 正常退出，检查 `"$preview/show_state.json"` 与 `"$preview/records.json"`。此预演不连接本机 VirtualDJ 或 OBS。

**交叉编译** 按需要选一条执行。目标输出各自独立，命令不会更改调用终端的 `GOOS`、`GOARCH`。

~~~sh
sh scripts/build.sh windows-amd64
sh scripts/build.sh linux-amd64
sh scripts/build.sh linux-arm64
sh scripts/build.sh darwin-amd64
sh scripts/build.sh darwin-arm64
~~~

例如从 Apple 芯片 Mac 为 Windows x64 打包，取 `dist/windows-amd64/game_server.exe`，用 `go version -m dist/windows-amd64/game_server.exe` 核对 `GOOS=windows`、`GOARCH=amd64`、`CGO_ENABLED=0`。Linux 和 macOS 目标的文件名是 `game_server`。若跨机器复制后丢失可执行位，可在目标机器执行 `chmod +x ./game_server`。

只需 Windows 后端单文件时，也可直接用 Go 编译。先执行本机测试，交叉编译变量仅作用于最后一条命令，避免在当前系统执行异平台测试二进制。

~~~sh
CGO_ENABLED=0 GOOS="$(go env GOHOSTOS)" GOARCH="$(go env GOHOSTARCH)" go test -count=1 -v ./...
mkdir -p dist/windows-amd64
CGO_ENABLED=0 GOOS=windows GOARCH=amd64 go build -ldflags="-s -w" -o dist/windows-amd64/game_server.exe ./cmd/game_server
~~~

单文件已嵌入页面和内置游戏。需要外部游戏时一并复制对应的 `custom/game/` 子目录。Windows 和 macOS 常规安装都支持本机 OBS 自动认证与场景接管。Windows 安装、插件宿主、真实 Spout 和防火墙验收需回到演出机或 Windows 测试机，详见[主工程](../README.md)。

### Windows x64

在 `VdjArcadeCore` 下执行以下 PowerShell 命令。

~~~powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\build_windows.ps1
~~~

脚本先运行 Go 测试，输出 `dist\game_server.exe`、配置模板、首次生成的默认 `config.json`、外部游戏和两个防火墙脚本。重复构建保留已有的 `dist\config.json`。开发配置与状态文件不进 Git。仅构建单文件时可单独运行以下命令。

~~~powershell
$env:CGO_ENABLED = '0'
$env:GOOS = 'windows'
$env:GOARCH = 'amd64'
go test -v ./...
go vet ./...
go build -ldflags="-s -w" -o dist/game_server.exe ./cmd/game_server
~~~

### 四端浏览器验收

在 `VdjArcadeCore` 运行 `node tests/aniso_match.mjs` 和 `node tests/aniso_games.mjs` 可独立检查四款游戏的规则与快照恢复。四端测试另覆盖联动版三款游戏、实机尺寸模拟、P1 和 P2 单独开局、暂停接管、棋盘同步、出局结算和大屏演示。

Go 测试使用临时目录、回环 UDP、真实 WebSocket 和本地模拟 OBS。Windows 批处理测试用替身记录命令参数，不改变防火墙。额外的浏览器测试需要 [Node.js](https://nodejs.org/en/download) 与 [Chrome](https://www.google.com/chrome/)，已验证 Node 24 与 `playwright-core@1.66.1`。它们仅用于开发验收。先按前文构建**本机**程序，运行浏览器测试前无需手动启动服务。

Linux / macOS 使用 `sh scripts/build.sh native` 的产物。

~~~sh
npm install --prefix ./tmp/ui --ignore-scripts --no-save --no-package-lock --no-audit --no-fund playwright-core@1.66.1
NODE_PATH="$PWD/tmp/ui/node_modules" node tests/browser.cjs
~~~

Windows PowerShell 默认使用 `scripts\build_windows.ps1` 的产物。

~~~powershell
npm.cmd install --prefix .\tmp\ui --ignore-scripts --no-save --no-package-lock --no-audit --no-fund playwright-core@1.66.1
$env:NODE_PATH = (Resolve-Path .\tmp\ui\node_modules).Path
node tests/browser.cjs
~~~

可用第一个参数显式指定本机程序，如 `node tests/browser.cjs dist/native/game_server.exe`。浏览器安装位置非标准时，将环境变量 `CHROME_PATH` 设为 Chrome 或 Chromium 可执行文件的绝对路径。测试会在隔离端口启动本机服务，检查四个页面、透明度和触控尺寸、执行 15 秒外部游戏，在 `tmp` 留下截图后发送关闭包。通过时输出 `Browser acceptance passed` 和退出耗时。Windows 防火墙规则、真机触控和真实 OBS 合成需另行验证。

从仓库根目录运行 `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\packaging\pack_release.ps1 -Arcade` 可同时编译、测试插件和服务并生成 `dist\VdjGameBridge_Arcade.zip`。整合包始终使用干净的配置模板，不导出开发机上的本地配置和演出记录。插件编译前提见 [主工程文档](../README.md)。
