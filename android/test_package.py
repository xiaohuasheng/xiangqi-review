"""核对安装包内容，验证无登录示例和快速试走。"""

import tempfile
from pathlib import Path
from xml.etree import ElementTree
from zipfile import ZipFile

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
manifest = ElementTree.parse(root / "android/AndroidManifest.xml").getroot()
version = manifest.attrib["{http://schemas.android.com/apk/res/android}versionName"]
apk = root / f"dist/棋局复盘-{version}-Android-arm64.apk"
with (
    ZipFile(apk) as z,
    tempfile.TemporaryDirectory() as folder,
    sync_playwright() as pw,
):
    names = set(z.namelist())
    assert {
        "lib/arm64-v8a/libreview.so",
        "classes.dex",
        "assets/pikafish.nnue",
    } <= names
    assert {k for k in names if k.endswith(".json")} == {"assets/sample.json"}
    assert not any(k.endswith((".p12", ".jks", ".pem", ".key")) for k in names)
    for key in names:
        if key.startswith("assets/web/"):
            z.extract(key, folder)
    b = pw.chromium.launch(channel="chrome", chromium_sandbox=True)
    for width, height in [(360, 660), (393, 759)]:
        p = b.new_page(
            viewport={"width": width, "height": height}, is_mobile=True, has_touch=True
        )
        p.set_default_timeout(4000)
        errors = []
        p.on("pageerror", lambda e, errors=errors: errors.append(str(e)))
        p.add_init_script(
            """const sample="""
            + z.read("assets/sample.json").decode()
            + """;
        window.Android={send:(id,raw)=>{
           const m=JSON.parse(raw)
           if(m.op==='games')reviewReply(id,{games:[sample],version:"1.4",updates:true})
           else if(m.op==='search')window.resolveSearch=()=>reviewReply(id,{lines:[]})
           else if(m.op==='updates'){window.checked=true;reviewReply(id,{})}
           else if(m.op==='sync'){window.syncOpened=true;reviewReply(id,{})}
        }}"""
        )
        p.goto((Path(folder) / "assets/web/index.html").as_uri())
        p.wait_for_selector("#board")
        assert "0 / 8" in p.inner_text("#step")
        p.tap("#next")
        assert p.input_value("#slider") == "1"
        p.tap("#prev")
        p.tap("#advice")
        box = p.locator("#board").bounding_box()
        for y in (6, 5, 3, 4):
            p.touchscreen.tap(
                box["x"] + 152 * box["width"] / 1840,
                box["y"] + (156 + 192 * y) * box["height"] / 2040,
            )
        assert "试走 2 手" in p.inner_text("#step")
        p.tap("#prev")
        assert "试走 1 手" in p.inner_text("#step")
        p.tap("#advice")
        p.evaluate("resolveSearch()")
        p.tap("#sync")
        assert p.evaluate("window.syncOpened") and not errors, errors
        # 在 APK 内实际打包的页面上模拟第 5 手无法核对，并验证重开后的续算。
        p.evaluate("""() => {
          window.failures=3
          window.originalSend=window.Android.send
          window.Android.send=(id,raw)=>{
            const m=JSON.parse(raw)
            const step=m.moves?m.moves.split(' ').length:0
            const fail=step===4 && window.failures-->0
            reviewReply(id,{lines:fail?[]:[{pv:current.moves[step],score:0}]})
          }
        }""")
        p.tap("#report")
        p.evaluate("analyze()")
        assert "第 5 手未完成" in p.inner_text("#items")
        assert p.evaluate("saved(current).n") == 4
        p.tap("#close")
        p.tap("#report")
        p.evaluate("window.failures=1")
        p.evaluate("analyze()")
        assert p.evaluate("saved(current).n") == 8
        assert "未完成" not in p.inner_text("#items")
        assert p.locator("[data-kind]:disabled").count() == 4
        # 两类混合的旧报告，验证筛选、定位、试走后返回和重新打开。
        p.evaluate("""()=>{
          const items=[{i:1,note:'漏杀',label:'炮８平５'},{i:5,note:'失误',label:'车９平８'},{i:6,note:'失误',label:'车二进七'}]
          storeReport(current,{n:8,items})
          showReport()
        }""")
        assert p.locator("[data-kind]").all_text_contents() == ["0个", "1个", "1个", "1个"]
        assert not p.locator("[data-review]").count()
        p.screenshot(path=str(root / "build/report-counts.png"))
        assert p.is_disabled('[data-side="红方"][data-kind="漏杀"]')
        p.tap('[data-side="红方"][data-kind="失误"]')
        assert p.locator("[data-review]").count() == 1 and p.is_visible('[data-review="6"]')
        p.tap("#reportBack")
        p.tap('[data-side="黑方"][data-kind="失误"]')
        assert p.locator("[data-review]").count() == 1 and p.is_visible('[data-review="5"]')
        p.screenshot(path=str(root / "build/report-list.png"))
        p.tap('[data-review="5"]')
        assert p.evaluate("ply===5 && trial.fen===current.positions[5]")
        p.tap("#advice")
        assert "黑方失误" in p.inner_text("#title") and p.is_visible('[data-review="5"]')
        p.tap("#reportBack")
        p.tap('[data-side="黑方"][data-kind="漏杀"]')
        assert (
            p.locator("[data-review]").count() == 1
            and p.locator('[data-review="1"]').count() == 1
        )
        p.tap("#close")
        p.tap("#report")
        assert p.locator("[data-kind]").count() == 4
        p.tap("#close")
        p.tap("#list")
        p.tap("#about")
        p.evaluate("() => {window.Android.send=window.originalSend}")
        p.tap("#updates")
        assert p.evaluate("window.checked")
        p.close()
    b.close()
print("安装包资源、示例、连续试走、悔棋、同步入口、报告重试和续算通过")
