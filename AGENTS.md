# VDJGame 仓库指引

进入本仓库时先读 [AGENT.md](AGENT.md) 的复现与验收清单。平台分工见 [README.md](README.md)，协议和设计约束见 [Design.md](Design.md)。

- 围绕目标自主执行、排错和复验，保留用户已有改动。优先用本地工具查代码和文档。需要外部资料时优先访问权威来源，避免不必要的图片搜索。
- 不读取或输出环境文件、密钥或客户数据。测试使用临时目录与模拟数据。保留已有架构、安全边界、下游协议和设计约定。
- Go 验收在 `VdjArcadeCore` 运行 `go test -v ./...` 和 `go vet ./...`。四端验收按说明运行 `node tests/browser.cjs`。Windows 整合验收在仓库根目录运行 `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\packaging\pack_release.ps1 -Arcade`。
- 如实报告测试结果与未验证项。修改指引时保留这些约束和验收入口。
