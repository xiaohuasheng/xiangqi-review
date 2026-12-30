package com.xhs.xiangqireview;

import android.app.AlertDialog;
import android.content.*;
import android.net.Uri;
import android.widget.Toast;
import java.io.*;
import java.net.*;
import org.json.*;

final class Updates {
    static final String REPO = "xiaohuasheng/xiangqi-review";
    static final String PAGE = "https://github.com/" + REPO + "/releases";
    static final String API = "https://api.github.com/repos/" + REPO + "/releases/latest";
    static final String APK = "xiangqi-review.apk";
    private final Review host;
    private boolean running, manual, failed, manualFailure;
    private static final String HELP = "请联系分享应用的棋友索取最新版 APK";
    private String pending;
    Updates(Review host) {
        this.host = host;
    }

    // 只接受正式版数字标签，按数字比较，避免把 1.10 判成比 1.9 旧。
    static boolean newer(String release, String installed) {
        if (!release.matches("v[0-9]{1,8}(\\.[0-9]{1,8}){1,2}")
            || !installed.matches("[0-9]{1,8}(\\.[0-9]{1,8}){1,2}"))
            return false;
        String[] a = release.substring(1).split("\\."), b = installed.split("\\.");
        for (int i = 0; i < Math.max(a.length, b.length); i++) {
            int x = i < a.length ? Integer.parseInt(a[i]) : 0;
            int y = i < b.length ? Integer.parseInt(b[i]) : 0;
            if (x != y)
                return x > y;
        }
        return false;
    }
    static String url(String tag) {
        return PAGE + "/download/" + tag + "/" + APK;
    }
    static String parse(JSONObject data) throws Exception {
        String tag = data.getString("tag_name");
        if (!tag.matches("v[0-9]{1,8}(\\.[0-9]{1,8}){1,2}") || data.getBoolean("draft")
            || data.getBoolean("prerelease"))
            throw new IOException();
        JSONArray files = data.getJSONArray("assets");
        for (int i = 0; i < files.length(); i++) {
            JSONObject file = files.getJSONObject(i);
            if (APK.equals(file.optString("name")) && "uploaded".equals(file.optString("state"))
                && file.optLong("size") > 0 && url(tag).equals(file.optString("browser_download_url")))
                return tag;
        }
        throw new IOException();
    }
    static String latest() throws Exception {
        try {
            return viaApi();
        } catch (Exception unavailable) {
            return viaPage();
        }
    }

    // 匿名接口限流时只检查官方发布页和附件的响应头，不跟随外部跳转。
    static String head(String address) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(address).openConnection();
        c.setConnectTimeout(5000);
        c.setReadTimeout(5000);
        c.setRequestMethod("HEAD");
        c.setRequestProperty("User-Agent", "XiangqiReview-Android");
        c.setInstanceFollowRedirects(false);
        c.setUseCaches(false);
        try {
            int status = c.getResponseCode();
            if (status == 200)
                return address;
            String target = c.getHeaderField("Location");
            if (status != 302 || target == null)
                throw new IOException();
            return target;
        } finally {
            c.disconnect();
        }
    }
    static String viaPage() throws IOException {
        String prefix = PAGE + "/tag/";
        String location = head(PAGE + "/latest");
        if (!location.startsWith(prefix))
            throw new IOException();
        String tag = location.substring(prefix.length());
        if (!tag.matches("v[0-9]{1,8}(\\.[0-9]{1,8}){1,2}"))
            throw new IOException();
        String asset = head(url(tag));
        if (!asset.equals(url(tag))
            && !asset.startsWith("https://release-assets.githubusercontent.com/"))
            throw new IOException();
        return tag;
    }
    static String viaApi() throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(API).openConnection();
        c.setConnectTimeout(6000);
        c.setReadTimeout(8000);
        c.setUseCaches(false);
        c.setInstanceFollowRedirects(false);
        c.setRequestProperty("Accept", "application/vnd.github+json");
        c.setRequestProperty("User-Agent", "XiangqiReview-Android");
        try {
            if (c.getResponseCode() != 200)
                throw new IOException();
            try (InputStream in = c.getInputStream();
                ByteArrayOutputStream bytes = new ByteArrayOutputStream()) {
                byte[] buf = new byte[8192];
                int n;
                while ((n = in.read(buf)) != -1) {
                    if (bytes.size() + n > 1024 * 1024)
                        throw new IOException();
                    bytes.write(buf, 0, n);
                }
                return parse(new JSONObject(bytes.toString("UTF-8")));
            }
        } finally {
            c.disconnect();
        }
    }
    void check(boolean explicit) {
        if (host.isDestroyed() || host.isFinishing())
            return;
        if (explicit) {
            manual = true;
            Toast.makeText(host, "正在检查更新…", Toast.LENGTH_SHORT).show();
        }
        if (running)
            return;
        pending = null;
        failed = false;
        running = true;
        new Thread(() -> {
            try {
                String tag = latest();
                String current =
                    host.getPackageManager().getPackageInfo(host.getPackageName(), 0).versionName;
                host.runOnUiThread(() -> finish(newer(tag, current) ? tag : ""));
            } catch (Exception e) {
                host.runOnUiThread(() -> finish(null));
            }
        }, "review-updates").start();
    }
    private void finish(String tag) {
        running = false;
        boolean explicit = manual;
        manual = false;
        if (host.isDestroyed() || host.isFinishing())
            return;
        if (tag != null && tag.isEmpty()) {
            if (explicit && host.resumed)
                Toast.makeText(host, "已是最新版本", Toast.LENGTH_LONG).show();
            return;
        }
        failed = tag == null;
        manualFailure = explicit;
        pending = tag;
        showPending();
    }
    void showPending() {
        if (!host.resumed || host.page != null || host.isFinishing() || host.isDestroyed())
            return;
        if (failed) {
            failed = false;
            if (manualFailure) {
                new AlertDialog.Builder(host)
                    .setTitle("无法检查更新")
                    .setMessage("暂时无法从 GitHub 获取版本信息。" + HELP + "，直接覆盖安装，无需卸载。")
                    .setPositiveButton("知道了", null)
                    .show();
            } else {
                Toast.makeText(host, "无法检查更新，" + HELP, Toast.LENGTH_LONG).show();
            }
            return;
        }
        if (pending == null)
            return;
        String tag = pending;
        pending = null;
        new AlertDialog.Builder(host)
            .setTitle("发现新版本 " + tag.substring(1))
            .setMessage("打开安装包后选择更新，无需卸载。若无法下载，" + HELP + "。")
            .setNegativeButton("稍后", null)
            .setPositiveButton("下载更新",
                (dialog, which) -> {
                    try {
                        host.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url(tag))));
                    } catch (ActivityNotFoundException e) {
                        Toast.makeText(host, "未找到浏览器，" + HELP, Toast.LENGTH_LONG).show();
                    }
                })
            .show();
    }
}
