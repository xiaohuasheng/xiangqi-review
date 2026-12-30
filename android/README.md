# 棋局复盘 Android 版

[下载最新版 APK](https://github.com/xiaohuasheng/xiangqi-review/releases/latest/download/xiangqi-review.apk) · [版本记录与源码](https://github.com/xiaohuasheng/xiangqi-review/releases)

报告首页左右两栏分别显示红方和黑方的漏杀、失误数量。点蓝色数字查看手数、实战和建议，点一手进入试走，点「返回列表」回到原处。兼容以前保存的报告。

适合 Android 9 及以上的 ARM64 手机。安装包可直接打开，视系统提示允许当前来源安装。请更新 Android System WebView 和 Chrome。仅供个人非商业赛后学习。

- 首次打开是示例棋。左右滑动翻步，点「推荐试走」可看前三种走法和实战，也可直接点棋子试走。点「报告」可分析全局。1.2 起逐手保存，失败时自动重试两次，仍失败会在报告中显示手数和原因。点「继续分析」可接着算。
- 点右上角「同步」，在天天象棋网页选择微信登录。出现二维码后点顶部「保存二维码」。Android 10 及以上保存到相册「棋局复盘」，Android 9 由系统选择保存位置。把图片发到自己的电脑或平板并打开，用本机微信「扫一扫」对准另一块屏幕，确认后回到复盘应用。不要退出登录页、转发给他人或直接在微信相册里识别。过期请刷新后重存，登录后删除图片。若识别不到二维码，也可以直接手动截图。登录后如未自动进入，请手动打开「棋谱 → 最近对局」。核对完成后点「完成」。最多检查最近 20 盘。
- 原局和报告在本机，覆盖更新请沿用原签名，卸载或清除应用数据会删除本机记录。没有内置账号和个人对局。网页变更可能影响同步。
- 本地分析使用 Pikafish，有限时搜索结果仅供参考，正分利于当前行棋方。请一起提供对应的源码包。引擎与本版程序代码按 GPLv3 提供，详见 assets/licenses/Copying.txt。网络权重受独立的 NNUE-License.md 约束，未经许可不得商用。规则库见 LICENSE-xiangqi.txt。

二维码定位使用 ZXing Core 3.5.3，许可见 ZXing-LICENSE.txt。应用只在点击保存时截取登录页面的可见区域并裁出二维码，不读取登录链接，不自动发送图片。

## 构建与验证

在 Apple Silicon Mac 上使用 JDK 21、Android SDK Platform 35、Build Tools 35.0.1、NDK r27d。设置 ANDROID_HOME 与 ANDROID_NDK_HOME。原工作区中直接执行 `bash android/build.sh`。若使用配套源码包，在解压根目录执行：

```bash
export PIKAFISH_NATIVE="$PWD/native" REVIEW_ASSETS="$PWD/assets"
bash android/build.sh
uv run --with playwright python android/test_package.py
```

构建脚本在 ~/.config/xiangqi-review/android 内生成个人签名文件。仅创建首次发布用的证书，后续使用原文件。自行编译的不同签名包无法覆盖原包。测试脚本需要本机 Chrome，只模拟桥接响应。可在安卓设备上用 adb install -r dist/*.apk 安装后断网测试「推荐试走」和「报告」。发布新版时在 AndroidManifest.xml 同时递增 versionCode 和 versionName，脚本会自动带上版本名。



## 更新和隐私

Android 1.4 起，启动时在后台检查本仓库最新正式版。也可从「对局 → 关于棋局复盘 → 检查更新」手动检查。发现新版本可点「下载更新」，由浏览器下载，打开 APK 后按系统提示覆盖安装。1.3 及以前请先手动安装一次。请勿卸载旧版。

检查更新会访问 GitHub 公开接口或发布页，不上传对局、二维码和登录信息。从 1.5 起，检查失败时会提示联系分享应用的棋友索取最新版 APK，可继续离线复盘。同步使用天天象棋官方网页，需要网络，网页调整可能影响同步。此项目为个人学习工具，与腾讯无隶属关系。

正式版使用 v主版本.次版本 标签，可带补丁号。安装包附件名固定为 xiangqi-review.apk。签名证书 SHA-256 为 `ac6ee2ba00259a33c77407a6980af2c1a5de482a4a5281762f9d5771fd6df715`。签名密钥由发布者保管，不进入仓库。
