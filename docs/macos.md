# macOS 上的 VirtualDJ、Syphon 和 OBS

本机方案适用于 Apple 芯片。游戏服务独立运行，VirtualDJ 启动时加载曲目桥接和视频发送插件。关闭 VirtualDJ 不会关闭场控。Mac 插件不含 Windows 的齿轮设置窗口。

## 构建和安装

安装 Xcode Command Line Tools、Go 1.22+、VirtualDJ 和 OBS。构建时会读取 /Applications/OBS.app 中的 Syphon.framework，运行时也需要该路径。根目录执行以下命令。

~~~sh
bash packaging/build_mac.sh
sh VdjArcadeCore/scripts/build.sh native
~~~

脚本校验 VirtualDJ SDK，取 Syphon 框架的头文件，编译和签名两个 arm64 bundle，运行主输出效果顺序测试。退出 VirtualDJ 后，将编译产物复制到以下位置。升级前请备份原有同名插件。

| dist/mac 下的产物 | ~/Library/Application Support/VirtualDJ/PluginsMacArm 下的目标目录 |
| --- | --- |
| VdjGameBridge.bundle | AutoStart |
| VDJSyphon.bundle | VideoEffect |

使用 Metal 视频引擎。桥接插件每 200 ms 报告主碟机状态，省略本地文件路径。状态和控制只走 IPv4 回环 UDP 19527 和 19528。反向指令仅接受来自游戏服务 19527 端口的单字段 JSON。桥接插件在启动时将 VDJSyphon 放到主效果链最后，纯音频模式下先打开 Visuals。用户随后可以手动切换效果。

## 配置和联调

源码构建时，配置文件在 `VdjArcadeCore/dist/native/config.json`。也可直接解压 [Apple 芯片 Mac 游戏服务](https://github.com/bqsgwys/VDJGame/releases/latest/download/VdjArcadeCore-macOS-arm64.tar.gz)，其中包含服务和游戏，两个 VirtualDJ 插件仍需在 Mac 上单独构建。首次安装时将服务旁的 `config.example.json` 复制为 `config.json`。升级请保留已有配置。改配置后重启游戏服务。

- 手机使用同一 Wi-Fi。设置 http.listen 为 0.0.0.0:8080，http.lan_interface 为 Wi-Fi 接口（如 en0），为 admin_pin、p1_key 和 p2_key 填写不同的随机访问码。在此模式下，只允许本机和所选接口的直连 IPv4 子网访问。大屏只在本机连接。访问码通过明文 HTTP 传输，现场请用受信任的专用网络。
- OBS 打开 WebSocket 服务器并保持认证，默认端口 4455。obs.enabled 与 obs.use_local_config 设为 true，保持默认回环 URL 和空 password。程序会从 macOS 的 OBS 配置目录读取本机认证。
- 在 OBS 当前节目场景的顶层建立一个 Syphon 客户端，选择 VirtualDJ 的 VDJGame Master。再建立一个透明浏览器源，地址为 http://127.0.0.1:8080/screen ，关闭隐藏时卸载。来源可任意命名。
- 游戏服务每 750 ms 按输入类型识别来源并读取实际基础画布，自动校正位置、层级及可见性。旧版的 `obs.scene_name`、`obs.source_name`、`obs.screen_source_name`、`obs.canvas_width` 和 `obs.canvas_height` 不再参与布局。来源缺失或不唯一时等待恢复。没有模糊滤镜时可把 `obs.filter_name` 设为空。
- 在服务目录运行 `./game_server`，打开 http://127.0.0.1:8080/admin ，确认 VDJ、OBS 指示灯和游戏目录。手机访问主机局域网 IP 的 /play/p1、/play/p2 或 /admin。

## 无独立视频窗口的 1080p 输出

VDJSyphon 1.1 使用 `VDJFLAG_VIDEO_FORRECORDING` 请求 VirtualDJ 在视频皮肤合成后提供录制纹理。发送器直接发布 Metal 纹理的实际尺寸，无需启动录像。

1. 在 VirtualDJ 选项中把 `recordVideoResolution` 设为 `1920x1080`。这个选项也会改变 VirtualDJ 自身的录像尺寸。
2. 保持主效果 VDJSyphon 开启，关闭独立视频输出窗口。可在场控的 VDJScript 输入框发送 `video_output off`。打开独立输出窗口时，VirtualDJ 可能改用显示器尺寸。
3. 在 OBS 检查 Syphon 来源的原始尺寸。此机实测独立窗口开启时为 2880×1800，关闭后为 1920×1080。OBS 基础画布、最终输出和浏览器源的分辨率均独立设置。

## 黑屏排查

先看 OBS 的 Syphon 来源，再看浏览器叠层。关闭独立窗口后如果仍然只有预览尺寸，先确认加载的是 VDJSyphon 1.1 或更新版本，再检查录制尺寸。

- 如有帧但画面纯黑，确认上游视频或 Visuals 有内容。若刚加了视频效果，在主效果列表关闭再开启 VDJSyphon，使发送器最后取图。
- 如来源尺寸为零，重新选择 VirtualDJ 的 VDJGame Master。每次创建发送器时实例 ID 都会变化。
- 如视频正常但没有游戏，检查本机 /screen 页面、浏览器源的地址和层级。待机且无曲目、公告和 DJ 信息时，网页透明属于正常状态。
