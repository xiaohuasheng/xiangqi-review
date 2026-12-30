package com.xhs.xiangqireview;

import android.content.*;
import android.graphics.*;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.provider.MediaStore;
import android.view.PixelCopy;
import android.webkit.WebView;
import android.widget.*;
import com.google.zxing.RGBLuminanceSource;
import com.google.zxing.NotFoundException;
import com.google.zxing.common.*;
import com.google.zxing.qrcode.detector.Detector;
import java.io.*;

final class LoginImage {
    private static final int CREATE = 73;
    private final Review host;
    private Bitmap pending;
    private int generation;
    private Button button;

    LoginImage(Review host) {
        this.host = host;
    }
    private boolean active() {
        return !host.isDestroyed() && host.generation == generation && host.page != null
            && "enter".equals(host.action);
    }
    private void done(String message) {
        if (button != null)
            button.setEnabled(true);
        button = null;
        if (message != null && !host.isDestroyed())
            Toast.makeText(host, message, Toast.LENGTH_LONG).show();
    }
    void capture(Button clicked) {
        WebView page = host.page;
        if (button != null || page == null || !"enter".equals(host.action))
            return;
        generation = host.generation;
        button = clicked;
        button.setEnabled(false);
        Rect rect = new Rect();
        int[] xy = new int[2];
        page.getLocationInWindow(xy);
        rect.set(xy[0], xy[1], xy[0] + page.getWidth(), xy[1] + page.getHeight());
        if (rect.isEmpty()) {
            done("请等二维码显示后再保存");
            return;
        }
        Bitmap frame = Bitmap.createBitmap(rect.width(), rect.height(), Bitmap.Config.ARGB_8888);
        try {
            PixelCopy.request(host.getWindow(), rect, frame, result -> {
                if (result != PixelCopy.SUCCESS || !active()) {
                    frame.recycle();
                    done("请等二维码显示后再保存");
                    return;
                }
                host.worker.execute(() -> {
                    try {
                        Bitmap qr = crop(frame);
                        host.runOnUiThread(() -> save(qr));
                    } catch (com.google.zxing.ReaderException | RuntimeException ex) {
                        host.runOnUiThread(() -> done("未找到二维码，请先点微信登录"));
                    } finally {
                        frame.recycle();
                    }
                });
            }, new Handler(host.getMainLooper()));
        } catch (IllegalArgumentException ex) {
            frame.recycle();
            done("请等二维码显示后再保存");
        }
    }

    // 只定位三个角，不解析登录内容。截取原图，补白并等比放大。
    static Bitmap crop(Bitmap frame) throws com.google.zxing.ReaderException {
        int w = frame.getWidth(), h = frame.getHeight();
        int[] pixels = new int[w * h];
        frame.getPixels(pixels, 0, w, 0, 0, w, h);
        BitMatrix matrix = new HybridBinarizer(new RGBLuminanceSource(w, h, pixels)).getBlackMatrix();
        DetectorResult result = new Detector(matrix).detect();
        com.google.zxing.ResultPoint[] p = result.getPoints();
        float dx = p[2].getX() - p[1].getX(), dy = p[0].getY() - p[1].getY();
        if (dx < 32 || dy < 32 || Math.abs(dx - dy) > dx * 0.08f)
            throw NotFoundException.getNotFoundInstance();
        float module = (dx + dy) / 2 / (result.getBits().getWidth() - 7);
        int pad = (int) Math.ceil(4 * module);
        Rect src = new Rect((int) p[1].getX() - pad, (int) p[1].getY() - pad,
            (int) Math.ceil(p[2].getX()) + pad, (int) Math.ceil(p[0].getY()) + pad);
        if (src.left < 0 || src.top < 0 || src.right > w || src.bottom > h)
            throw NotFoundException.getNotFoundInstance();
        int scale = Math.max(1, Math.min(6, 720 / src.width()));
        int margin = pad * scale;
        Bitmap image = Bitmap.createBitmap(src.width() * scale + 2 * margin,
            src.height() * scale + 2 * margin, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(image);
        canvas.drawColor(Color.WHITE);
        canvas.drawBitmap(frame, src,
            new Rect(margin, margin, image.getWidth() - margin, image.getHeight() - margin),
            new Paint(0));
        return image;
    }
    private void save(Bitmap qr) {
        if (!active()) {
            qr.recycle();
            done(null);
            return;
        }
        String name = "棋局复盘-扫码-" + System.currentTimeMillis() + ".png";
        if (Build.VERSION.SDK_INT < 29) {
            pending = qr;
            try {
                host.startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
                                                .addCategory(Intent.CATEGORY_OPENABLE)
                                                .setType("image/png")
                                                .putExtra(Intent.EXTRA_TITLE, name),
                    CREATE);
            } catch (ActivityNotFoundException e) {
                pending = null;
                qr.recycle();
                done("请用系统截图保存");
            }
        } else
            write(qr, name, null);
    }
    void document(int code, int result, Intent data) {
        if (code != CREATE || pending == null)
            return;
        Bitmap qr = pending;
        pending = null;
        if (result != Review.RESULT_OK || data == null || data.getData() == null || !active()) {
            qr.recycle();
            done(null);
            return;
        }
        write(qr, null, data.getData());
    }
    private void write(Bitmap qr, String name, Uri document) {
        host.worker.execute(() -> {
            ContentResolver resolver = host.getContentResolver();
            Uri uri = document;
            try {
                ContentValues values = new ContentValues();
                if (document == null) {
                    values.put(MediaStore.Images.Media.DISPLAY_NAME, name);
                    values.put(MediaStore.Images.Media.MIME_TYPE, "image/png");
                    values.put(MediaStore.Images.Media.RELATIVE_PATH, "Pictures/棋局复盘");
                    values.put(MediaStore.Images.Media.IS_PENDING, 1);
                    uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
                }
                if (uri == null)
                    throw new IOException();
                try (OutputStream out = resolver.openOutputStream(uri)) {
                    if (out == null || !qr.compress(Bitmap.CompressFormat.PNG, 100, out))
                        throw new IOException();
                }
                if (document == null) {
                    values.clear();
                    values.put(MediaStore.Images.Media.IS_PENDING, 0);
                    if (resolver.update(uri, values, null, null) != 1)
                        throw new IOException();
                }
                host.runOnUiThread(()
                                       -> done((document == null ? "已存相册" : "已保存")
                                           + "，请在自己的另一台设备上打开，用本机微信扫码"));
            } catch (IOException | RuntimeException e) {
                if (document == null && uri != null)
                    try {
                        resolver.delete(uri, null, null);
                    } catch (RuntimeException ignored) {
                    }
                host.runOnUiThread(() -> done("保存失败，请用系统截图"));
            } finally {
                qr.recycle();
            }
        });
    }
}
