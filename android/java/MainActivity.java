package io.github.harrshdesigns.lanchess;

import android.app.Activity;
import android.content.ClipData;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.speech.tts.TextToSpeech;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceError;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.window.OnBackInvokedDispatcher;
import android.widget.FrameLayout;
import android.widget.Toast;
import java.io.IOException;
import java.io.OutputStream;
import java.util.Collections;

/** Shows the website build that is packed inside the app, served from a private https address. */
public class MainActivity extends Activity {
  private static final String HOST = "appassets.androidplatform.net";
  private static final int PICK_FILE = 1;
  /** Back closes what is on top, then goes to the screen before; only on the home screen does it answer false. */
  private static final String BACK = "(function () {"
      + "var top = document.querySelector('.decline-challenge, .glass-scrim, .phone-backdrop, [aria-label=\\'Cancel promotion\\'], .result-sign .close');"
      + "if (top) { top.click(); return true; }"
      + "if (location.hash.replace(/^#\\/?/, '') === '') return false;"
      + "if (history.length > 1) history.back(); else location.hash = '#/';"
      + "return true; })()";
  private WebView web;
  private ValueCallback<Uri[]> picking;
  private TextToSpeech voice;

  @Override
  protected void onCreate(Bundle saved) {
    super.onCreate(saved);
    web = new WebView(this);
    WebSettings settings = web.getSettings();
    settings.setJavaScriptEnabled(true);
    settings.setDomStorageEnabled(true);
    settings.setMediaPlaybackRequiresUserGesture(false);
    settings.setAllowFileAccess(false);
    settings.setAllowContentAccess(false);
    web.addJavascriptInterface(this, "LanChessApp");
    web.setWebViewClient(new WebViewClient() {
      @Override
      public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        return HOST.equals(request.getUrl().getHost()) ? asset(request.getUrl().getPath()) : null;
      }

      @Override
      public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        // Only the game is shown in here, from the app or from a PC at home; anything else goes to the browser.
        if (HOST.equals(request.getUrl().getHost()) || atHome(request.getUrl())) return false;
        startActivity(new Intent(Intent.ACTION_VIEW, request.getUrl()));
        return true;
      }

      @Override
      public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
        if (!request.isForMainFrame() || !atHome(request.getUrl())) return;
        Toast.makeText(MainActivity.this, "Could not reach that PC. Check the address and Wi-Fi.", Toast.LENGTH_LONG).show();
        view.loadUrl("https://" + HOST + "/");
      }
    });
    web.setWebChromeClient(new WebChromeClient() {
      @Override
      public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
        if (picking != null) picking.onReceiveValue(null);
        picking = callback;
        startActivityForResult(params.createIntent(), PICK_FILE);
        return true;
      }
    });

    // Keep the game clear of the status bar, the navigation bar and the keyboard.
    FrameLayout frame = new FrameLayout(this);
    frame.addView(web);
    frame.setOnApplyWindowInsetsListener((view, insets) -> {
      if (Build.VERSION.SDK_INT >= 30) {
        android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.ime() | WindowInsets.Type.displayCutout());
        view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
      } else {
        view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(), insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
      }
      return insets;
    });
    setContentView(frame);
    // From Android 13 the back gesture arrives here; onBackPressed is no longer called on new versions.
    if (Build.VERSION.SDK_INT >= 33) getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::back);
    if (saved == null || web.restoreState(saved) == null) web.loadUrl("https://" + HOST + "/");
  }

  private WebResourceResponse asset(String path) {
    String name = path.equals("/") ? "/index.html" : path;
    String end = name.substring(name.lastIndexOf('.') + 1);
    String type = end.equals("html") ? "text/html"
        : end.equals("js") || end.equals("mjs") ? "text/javascript"
        : end.equals("css") ? "text/css"
        : end.equals("wasm") ? "application/wasm"
        : end.equals("svg") ? "image/svg+xml"
        : end.equals("png") ? "image/png"
        : end.equals("json") || end.equals("webmanifest") ? "application/json"
        : "application/octet-stream";
    try {
      return new WebResourceResponse(type, null, getAssets().open("www" + name));
    } catch (IOException missing) {
      return new WebResourceResponse("text/plain", null, 404, "Not found", Collections.emptyMap(), null);
    }
  }

  /** "Save PGN" and "Board image": write the file to the phone's Downloads folder. */
  @JavascriptInterface
  public void save(String name, String type, String base64) {
    String message = "Saved to Downloads";
    try {
      ContentValues values = new ContentValues();
      values.put(MediaStore.Downloads.DISPLAY_NAME, name);
      values.put(MediaStore.Downloads.MIME_TYPE, type);
      values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
      Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
      try (OutputStream out = getContentResolver().openOutputStream(uri)) {
        out.write(Base64.decode(base64, Base64.DEFAULT));
      }
    } catch (Exception e) {
      message = "Could not save the file";
    }
    final String text = message;
    runOnUiThread(() -> Toast.makeText(this, text, Toast.LENGTH_SHORT).show());
  }

  /** A plain-http address on the home network. */
  private static boolean atHome(Uri url) {
    String host = url.getHost();
    return "http".equals(url.getScheme()) && host != null
        && host.matches("(10|192\\.168|172\\.(1[6-9]|2\\d|3[01])|169\\.254)(\\.\\d{1,3}){2,3}");
  }

  /** "Say moves aloud": the web view has no speech of its own. */
  @JavascriptInterface
  public void speak(String text) {
    runOnUiThread(() -> {
      if (voice != null) {
        voice.speak(text, TextToSpeech.QUEUE_FLUSH, null, "move");
        return;
      }
      voice = new TextToSpeech(this, status -> {
        if (status == TextToSpeech.SUCCESS) voice.speak(text, TextToSpeech.QUEUE_FLUSH, null, "move");
      });
    });
  }

  @Override
  protected void onDestroy() {
    if (voice != null) voice.shutdown();
    super.onDestroy();
  }

  /** The screen stays on while a game is being played. */
  @JavascriptInterface
  public void keepAwake(boolean on) {
    runOnUiThread(() -> {
      if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
      else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    });
  }

  /** "Share": put the picture in the gallery and offer it, with the moves, to other apps. */
  @JavascriptInterface
  public void share(String name, String base64, String text) {
    try {
      ContentValues values = new ContentValues();
      values.put(MediaStore.Images.Media.DISPLAY_NAME, name);
      values.put(MediaStore.Images.Media.MIME_TYPE, "image/png");
      values.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/LAN Chess");
      Uri uri = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
      try (OutputStream out = getContentResolver().openOutputStream(uri)) {
        out.write(Base64.decode(base64, Base64.DEFAULT));
      }
      Intent send = new Intent(Intent.ACTION_SEND).setType("image/png")
          .putExtra(Intent.EXTRA_STREAM, uri).putExtra(Intent.EXTRA_TEXT, text)
          .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
      send.setClipData(ClipData.newRawUri(name, uri));
      startActivity(Intent.createChooser(send, "Share game"));
    } catch (Exception e) {
      runOnUiThread(() -> Toast.makeText(this, "Could not share", Toast.LENGTH_SHORT).show());
    }
  }

  @Override
  protected void onActivityResult(int request, int result, Intent data) {
    if (request != PICK_FILE || picking == null) return;
    picking.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
    picking = null;
  }

  @Override
  protected void onSaveInstanceState(Bundle out) {
    super.onSaveInstanceState(out);
    web.saveState(out);
  }

  @Override
  @SuppressWarnings("deprecation")
  public void onBackPressed() {
    back();
  }

  private void back() {
    web.evaluateJavascript(BACK, handled -> {
      if ("true".equals(handled)) return;
      // Back from the PC's first screen returns to the app's own.
      String url = web.getUrl();
      if (url != null && atHome(Uri.parse(url))) web.loadUrl("https://" + HOST + "/");
      else finish();
    });
  }
}
