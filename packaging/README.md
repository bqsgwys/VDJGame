# 源码同步与网页发布

清华 `origin/main` 是主仓库，GitHub `github/main` 是源码镜像。本机钩子在清华接受推送、更新本地跟踪引用后运行，复核远端提交，再推送 GitHub。源仓库保留历史，镜像排除旧 `releases/` 目录和仅更新该目录的提交，因此提交号会不同。用 `git diff origin/main github/main` 核对当前文件。两个站点的同名发布标签分别指向各自提交。

## 一次性配置

在发布工作副本根目录操作。需要支持 `reference-transaction` 的 Git 和 Python 3。两个远程的项目路径必须与 `vdj_release.py` 中的项目一致。

- 在本机 Git 私有目录的 `.env` 中分两行配置 `GITHUB_TOKEN` 和 `GITLAB_TOKEN`。不要放到工作树、命令行或远程 URL 中。
- GitHub 使用仅限这个仓库的 fine-grained token，授予 Contents 读写。GitLab 使用项目访问令牌，需要 API、仓库写入权限和允许推送目标分支、创建标签的项目角色。
- 运行下列命令安装本地钩子和按项目匹配的 Git HTTPS 凭据助手。更新脚本后重新安装。其他人的工作副本不会自动安装钩子。

~~~sh
python packaging/sync_github.py install
python packaging/vdj_release.py configure
python packaging/vdj_release.py check
~~~

未配置令牌的站点可回退到 SSH 推送源码。两站的网页发布需要各自的 API 令牌。

## 日常推送

提交源码后运行 `git push origin main`。普通源码提交只同步源码。仅在本次推送的最后一条提交更新 `packaging/release.json` 且本机构建产物哈希全部匹配时才发布。钩子不更新 `releases` 分支。

## 发布新版

1. 按[验收清单](../AGENT.md)构建并验证 Windows 互动版，得到 `dist/VdjGameBridge_Arcade.zip`。使用相同源码构建 Apple 芯片版服务，放入 `VdjArcadeCore/dist/darwin-arm64/game_server`。可在 POSIX shell 运行 `sh VdjArcadeCore/scripts/build.sh darwin-arm64`。
2. 运行 `python packaging/assemble_release.py`。脚本核对游戏文件，生成热更新 ZIP、Mac 服务归档及三份文件的 SHA-256 清单。已备好三个产物时可单独运行 `python packaging/vdj_release.py prepare` 更新清单。
3. 把清单和源码一同提交，运行 `git push origin main`。脚本按清华提交号前 12 位命名 `arcade-<提交号>`，清华使用通用软件包和 Release 下载链接，GitHub 使用 Release 附件。无需提交二进制包。

清华推送成功后，镜像或发布失败不会回滚主仓库。保留相同的本地产物和提交，在下次推送前运行 `python packaging/sync_github.py main` 补传。脚本会复核已上传的文件，遇到同名不同内容的文件或不同提交上的同名标签会停止。
