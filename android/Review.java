package com.xhs.xiangqireview;

import android.app.Activity;
import android.os.Bundle;
import android.view.*;
import android.widget.*;
import android.webkit.*;
import android.util.AtomicFile;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.*;
import org.json.*;

public final class Review extends Activity {
    static {
        System.loadLibrary("review");
    }
    static native String analyze(
        String fen, String weight, String moves, String choices, int count, int time);
    static final String LOCAL = "https://appassets.androidplatform.net/",
                        HOME = "https://h5login.qqchess.qq.com/";
    final ExecutorService worker = Executors.newSingleThreadExecutor();
    LinearLayout root, panel;
    WebView board, page;
    TextView status;
    Button saveCode;
    final LoginImage loginImage = new LoginImage(this);
    @Override
    protected void onActivityResult(int code, int result, android.content.Intent data) {
        super.onActivityResult(code, result, data);
        loginImage.document(code, result, data);
    }
    String script, action, gid;
    int added, retries, previous, paging, waiting;
    boolean resumed;
    final Updates updates = new Updates(this);
    int generation;

    String asset(String name) throws IOException {
        try (InputStream in = getAssets().open(name);
            ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            copy(in, out);
            return out.toString("UTF-8");
        }
    }
    static void copy(InputStream in, OutputStream out) throws IOException {
        byte[] buf = new byte[65536];
        int n;
        while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
    }
    static void save(File file, InputStream in) throws IOException {
        AtomicFile target = new AtomicFile(file);
        FileOutputStream out = target.startWrite();
        try {
            copy(in, out);
            target.finishWrite(out);
        } catch (IOException e) {
            target.failWrite(out);
            throw e;
        }
    }
    File game(String id) {
        return new File(getFilesDir(), "game-" + id + ".json");
    }
    JSONObject handle(JSONObject msg) throws Exception {
        String op = msg.getString("op");
        if (op.equals("sync")) {
            runOnUiThread(this::openSync);
            return new JSONObject();
        }
        if (op.equals("updates")) {
            runOnUiThread(() -> updates.check(true));
            return new JSONObject();
        }
        if (op.equals("games")) {
            JSONArray games = new JSONArray();
            File[] files = getFilesDir().listFiles();
            if (files != null)
                for (File file : files) {
                    if (!file.getName().matches("game-[0-9]{5,18}\\.json"))
                        continue;
                    try {
                        JSONObject g = new JSONObject(
                            new String(new AtomicFile(file).readFully(), StandardCharsets.UTF_8));
                        if (!g.getJSONObject("moveinfo").getString("movelist").isEmpty())
                            games.put(g);
                    } catch (IOException | JSONException ignored) {
                    }
                }
            if (games.length() == 0)
                games.put(new JSONObject(asset("sample.json")));
            return new JSONObject()
                .put("games", games)
                .put("version", getPackageManager().getPackageInfo(getPackageName(), 0).versionName)
                .put("updates", true);
        }
        if (!op.equals("search"))
            throw new IOException();
        File weight = new File(getFilesDir(), "pikafish.nnue");
        if (!weight.exists())
            try (InputStream in = getAssets().open("pikafish.nnue")) {
                save(weight, in);
            }
        String fen = msg.getString("fen"), moves = msg.getString("moves"),
               choices = msg.getString("choices");
        if (fen.length() > 160 || moves.length() > 18000 || choices.length() > 100)
            throw new IOException();
        return new JSONObject(analyze(fen, weight.getAbsolutePath(), moves, choices,
            Math.max(1, Math.min(4, msg.getInt("count"))),
            Math.max(80, Math.min(1200, msg.getInt("ms")))));
    }
    final class Bridge {
        // 仅本地复盘页可用。在显示新进度之前完成写入，避免强制退出丢失最近几手。
        private File reportFile(String id) throws IOException {
            if (id == null || !id.matches("example|[0-9]{5,18}"))
                throw new IOException();
            return new File(getFilesDir(), "report-" + id + ".json");
        }
        @JavascriptInterface
        public boolean saveReport(String id, String data) {
            try {
                save(reportFile(id), new ByteArrayInputStream(data.getBytes(StandardCharsets.UTF_8)));
                return true;
            } catch (IOException e) {
                return false;
            }
        }
        @JavascriptInterface
        public String readReport(String id) {
            try {
                return new String(new AtomicFile(reportFile(id)).readFully(), StandardCharsets.UTF_8);
            } catch (IOException e) {
                return null;
            }
        }

        @JavascriptInterface
        public void send(int id, String data) {
            if (worker.isShutdown() || data == null)
                return;
            worker.execute(() -> {
                String reply;
                try {
                    reply = handle(new JSONObject(data)).toString();
                } catch (Exception e) {
                    reply = "{\"error\":\"本机处理失败，请重试\"}";
                }
                String js = "reviewReply(" + id + "," + reply + ")";
                runOnUiThread(() -> {
                    if (!isDestroyed())
                        board.evaluateJavascript(js, null);
                });
            });
        }
    }
    WebView web() {
        WebView w = new WebView(this);
        WebSettings cfg = w.getSettings();
        cfg.setJavaScriptEnabled(true);
        cfg.setDomStorageEnabled(true);
        cfg.setAllowFileAccess(false);
        cfg.setAllowContentAccess(false);
        return w;
    }
    @Override
    public void onCreate(Bundle state) {
        super.onCreate(state);
        root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setFitsSystemWindows(true);
        setContentView(root);
        board = web();
        board.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest req) {
                return true;
            }
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView w, WebResourceRequest req) {
                String url = req.getUrl().toString();
                if (url.startsWith(LOCAL)
                    && url.substring(LOCAL.length()).matches("[a-z]+[.](js|html|css)")) {
                    String mime = url.endsWith(".js") ? "application/javascript"
                        : url.endsWith(".css")        ? "text/css"
                                                      : "text/html";
                    try {
                        return new WebResourceResponse(
                            mime, "UTF-8", getAssets().open("web/" + url.substring(LOCAL.length())));
                    } catch (IOException ignored) {
                    }
                }
                return new WebResourceResponse("text/plain", "UTF-8", null);
            }
        });
        board.addJavascriptInterface(new Bridge(), "Android");
        root.addView(board, -1, -1);
        board.loadUrl(LOCAL + "index.html");
        updates.check(false);
    }
    void openSync() {
        if (isDestroyed() || page != null)
            return;
        try {
            script = asset("recent.js");
        } catch (IOException e) {
            Toast.makeText(this, "缺少同步脚本", Toast.LENGTH_LONG).show();
            return;
        }
        board.setVisibility(View.GONE);
        panel = new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);
        LinearLayout bar = new LinearLayout(this);
        Button done = new Button(this), retry = new Button(this);
        done.setText("完成");
        retry.setText("重试");
        done.setOnClickListener(v -> closeSync());
        retry.setOnClickListener(v -> begin());
        status = new TextView(this);
        status.setGravity(Gravity.CENTER);
        bar.addView(done);
        saveCode = new Button(this);
        saveCode.setText("保存二维码");
        saveCode.setOnClickListener(v -> loginImage.capture(saveCode));
        bar.addView(saveCode, new LinearLayout.LayoutParams(0, -2, 1));
        bar.addView(retry);
        panel.addView(bar, -1, -2);
        panel.addView(status, -1, -2);
        page = web();
        WebSettings cfg = page.getSettings();
        cfg.setUseWideViewPort(true);
        cfg.setLoadWithOverviewMode(true);
        cfg.setUserAgentString("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) "
            + "Chrome/131.0.0.0 Safari/537.36");
        page.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest req) {
                return !"https".equals(req.getUrl().getScheme());
            }
        });
        panel.addView(page, -1, -1);
        root.addView(panel, -1, -1);
        begin();
    }
    void begin() {
        action = "enter";
        gid = "";
        added = retries = previous = paging = waiting = 0;
        saveCode.setEnabled(true);
        status.setText("点微信登录，出码后保存到相册");
        page.loadUrl(HOME);
        schedule(++generation);
    }
    void schedule(int token) {
        if (token == generation && page != null && !action.equals("done"))
            page.postDelayed(() -> poll(token), waiting == 1 ? 180 : 950);
    }
    // 只在官方页面读取对局，异步操作完成后再取结果。
    void poll(int token) {
        if (token != generation || page == null)
            return;
        String url = page.getUrl();
        if (!resumed || url == null || !url.startsWith(HOME)) {
            schedule(token);
            return;
        }
        String js = "(()=>{if(location.origin!=='https://h5login.qqchess.qq.com')return null;"
            + "const k='__review" + token
            + "';if(window[k]){const r=window[k];if(r.waiting)return null;delete window[k];return r;}"
            + "window[k]={waiting:true};(" + script + ")('" + action + "','" + gid
            + "').then(r=>window[k]=r||{}).catch(()=>window[k]={});return null})()";
        page.evaluateJavascript(js, result -> {
            if (token != generation)
                return;
            try {
                if (result == null || result.equals("null")) {
                    if (++waiting > 20)
                        finishSync("网页无响应，请重试");
                } else {
                    waiting = 0;
                    JSONObject row = new JSONObject(result);
                    if (row.optBoolean("ok")) {
                        retries = 0;
                        advance(row);
                    } else if (++retries >= 20) {
                        if (action.equals("enter"))
                            status.setText("登录后打开棋谱 › 最近对局");
                        else
                            finishSync("已同步 " + added + " 盘，可重试");
                    }
                }
            } catch (Exception e) {
                finishSync("读取失败，请重试");
            }
            schedule(token);
        });
    }
    void finishSync(String text) {
        action = "done";
        status.setText(text);
    }
    void advance(JSONObject row) throws Exception {
        switch (action) {
            case "enter":
                action = "list";
                saveCode.setEnabled(false);
                status.setText("正在核对最近对局");
                break;
            case "list":
                JSONArray ids = row.getJSONArray("ids");
                int total = Math.min(20, row.optInt("total", ids.length()));
                for (int i = 0; i < Math.min(ids.length(), 20); i++) {
                    String id = ids.getString(i);
                    if (id.matches("[0-9]{5,18}") && !game(id).exists()) {
                        gid = id;
                        action = "open";
                        status.setText("同步第 " + (added + 1) + " 盘");
                        return;
                    }
                }
                if (previous != ids.length())
                    paging = 0;
                previous = ids.length();
                if (previous < total && paging++ < 2)
                    action = "more";
                else
                    finishSync("已核对 " + Math.min(20, previous) + " 盘，点完成");
                break;
            case "open":
                action = "read";
                break;
            case "read":
                JSONObject g = row.getJSONObject("data");
                String line = g.getJSONObject("moveinfo").getString("movelist");
                // 无着法的对局保存后跳过，避免重复打开。
                if (!gid.equals(g.getString("id")) || line.length() > 12000
                    || !line.matches("(?:[0-8][0-9])*+") || line.length() % 4 != 0)
                    throw new IOException();
                g.getJSONObject("players").getJSONObject("red");
                g.getJSONObject("players").getJSONObject("black");
                save(
                    game(gid), new ByteArrayInputStream(g.toString().getBytes(StandardCharsets.UTF_8)));
                added++;
                action = "close";
                break;
            case "more":
            case "close":
                action = "list";
                break;
        }
    }
    void closeSync() {
        generation++;
        CookieManager.getInstance().flush();
        root.removeView(panel);
        panel.removeView(page);
        page.destroy();
        page = null;
        updates.showPending();
        board.setVisibility(View.VISIBLE);
        board.evaluateJavascript("loadGames(true)", null);
    }
    @Override
    protected void onPause() {
        resumed = false;
        super.onPause();
    }
    @Override
    protected void onResume() {
        super.onResume();
        resumed = true;
        updates.showPending();
    }
    @Override
    public void onBackPressed() {
        if (page != null) {
            closeSync();
            return;
        }
        board.evaluateJavascript("(()=>{if($('sheet').open){if(!$('reportBack').hidden)$('reportBack')."
                + "click();else $('sheet').close();return "
                + "true}if(trial){$('advice').click();return true}return false})()",
            value -> {
                if (!"true".equals(value))
                    moveTaskToBack(true);
            });
    }
    @Override
    protected void onDestroy() {
        generation++;
        worker.shutdownNow();
        if (page != null) {
            panel.removeView(page);
            page.destroy();
        }
        root.removeAllViews();
        board.destroy();
        super.onDestroy();
    }
}
