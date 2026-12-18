package hk.org.ha.tkoh.displayplayer;

import android.app.Activity;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.text.Editable;
import android.text.TextWatcher;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import com.caverock.androidsvg.SVG;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;

public class SettingsActivity extends Activity {
  static final int RESULT_EXIT = RESULT_FIRST_USER;
  private static final String FALLBACK_ORIGIN = "https://103.68.62.241:3243";

  private static final class ShortcutButton {
    final String name;
    final String link;

    ShortcutButton(String name, String link) {
      this.name = name;
      this.link = link;
    }
  }

  private ConfigStore configStore;
  private EditText linkInput;
  private EditText reloadHoursInput;
  private String defaultOrigin = FALLBACK_ORIGIN;
  private final ArrayList<ShortcutButton> shortcutButtons = new ArrayList<>();
  private final ArrayList<Button> presetButtons = new ArrayList<>();
  private final ArrayList<String> presetMatchKeys = new ArrayList<>();

  @Override
  protected void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
    configStore = new ConfigStore(this);
    JSONObject config = configStore.load();

    int pad = dp(20);
    int gap = dp(10);

    LinearLayout card = new LinearLayout(this);
    card.setOrientation(LinearLayout.VERTICAL);
    card.setPadding(pad, pad, pad, pad);
    card.setBackground(gradient(0xFF111827, 0xFF0B1220));

    LinearLayout header = new LinearLayout(this);
    header.setOrientation(LinearLayout.HORIZONTAL);
    header.setGravity(Gravity.CENTER_VERTICAL);
    header.setPadding(0, 0, 0, dp(14));

    ImageView badge = wiseIcon();
    LinearLayout.LayoutParams badgeLp = new LinearLayout.LayoutParams(dp(36), dp(36));
    badgeLp.rightMargin = dp(12);
    header.addView(badge, badgeLp);

    LinearLayout titles = new LinearLayout(this);
    titles.setOrientation(LinearLayout.VERTICAL);

    TextView title = new TextView(this);
    title.setText("Display Settings");
    title.setTextColor(Color.WHITE);
    title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 18);
    title.setTypeface(title.getTypeface(), android.graphics.Typeface.BOLD);

    TextView subtitle = new TextView(this);
    subtitle.setText("Configure this device's display URL");
    subtitle.setTextColor(0xFF94A3B8);
    subtitle.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);

    titles.addView(title);
    titles.addView(subtitle);
    LinearLayout.LayoutParams titlesLp = new LinearLayout.LayoutParams(
        0,
        ViewGroup.LayoutParams.WRAP_CONTENT,
        1
    );
    header.addView(titles, titlesLp);

    TextView versionView = new TextView(this);
    versionView.setText("v" + appVersionName());
    versionView.setTextColor(0xFF94A3B8);
    versionView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
    versionView.setGravity(Gravity.END | Gravity.CENTER_VERTICAL);
    header.addView(versionView);

    TextView linkLabel = label("Link");
    linkInput = input(config.optString("link", ""),
        "http://host:port/VenueBooking/Display/Merge",
        android.text.InputType.TYPE_CLASS_TEXT | android.text.InputType.TYPE_TEXT_VARIATION_URI);
    linkInput.addTextChangedListener(new TextWatcher() {
      @Override public void beforeTextChanged(CharSequence s, int start, int count, int after) {}
      @Override public void onTextChanged(CharSequence s, int start, int before, int count) {}
      @Override public void afterTextChanged(Editable s) {
        markActivePreset();
      }
    });

    loadShortcutButtons();

    LinearLayout presets = new LinearLayout(this);
    presets.setOrientation(LinearLayout.VERTICAL);
    presets.setPadding(0, dp(8), 0, dp(4));

    LinearLayout row = null;
    for (int i = 0; i < shortcutButtons.size(); i++) {
      if (i % 2 == 0) {
        row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        presets.addView(row, fieldLp());
      }
      ShortcutButton item = shortcutButtons.get(i);
      Button chip = presetButton(item.name, item.link);
      presetButtons.add(chip);
      presetMatchKeys.add(presetMatchKey(item.link));
      LinearLayout.LayoutParams chipLp = new LinearLayout.LayoutParams(
          0,
          ViewGroup.LayoutParams.WRAP_CONTENT,
          1
      );
      chipLp.rightMargin = (i % 2 == 0) ? dp(8) : 0;
      chipLp.bottomMargin = dp(8);
      row.addView(chip, chipLp);
    }

    TextView reloadLabel = label("Reload hours (0 = off)");
    LinearLayout.LayoutParams reloadLabelLp = new LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.WRAP_CONTENT
    );
    reloadLabelLp.topMargin = gap;
    reloadLabel.setLayoutParams(reloadLabelLp);

    reloadHoursInput = input(String.valueOf(config.optInt("reloadHours", 12)),
        "12",
        android.text.InputType.TYPE_CLASS_NUMBER);

    TextView hint = new TextView(this);
    hint.setText(
        "24h kiosk tip: set Reload hours to 12–24 (soft reload only, no cache wipe). "
            + "0 = never reload (not recommended for long runs). "
            + "Force refresh clears cache once after a server frontend update."
    );
    hint.setTextColor(0xFF94A3B8);
    hint.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
    hint.setPadding(0, dp(10), 0, dp(14));

    LinearLayout buttons = new LinearLayout(this);
    buttons.setOrientation(LinearLayout.HORIZONTAL);
    buttons.setGravity(Gravity.CENTER_VERTICAL);

    Button exit = actionButton("Exit", 0xFFDC2626);
    exit.setOnClickListener(v -> {
      setResult(RESULT_EXIT);
      finish();
    });

    LinearLayout rightButtons = new LinearLayout(this);
    rightButtons.setOrientation(LinearLayout.HORIZONTAL);
    rightButtons.setGravity(Gravity.END);

    Button cancel = actionButton("Cancel", 0xFF1E293B);
    cancel.setOnClickListener(v -> finish());

    Button forceRefresh = actionButton("Force refresh", 0xFF1E293B);
    forceRefresh.setOnClickListener(v -> forceRefreshAndSave());

    Button save = actionButton("Save", 0xFF16A34A);
    save.setOnClickListener(v -> saveConfig());

    LinearLayout.LayoutParams cancelLp = new LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.WRAP_CONTENT,
        ViewGroup.LayoutParams.WRAP_CONTENT
    );
    cancelLp.rightMargin = gap;
    LinearLayout.LayoutParams forceLp = new LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.WRAP_CONTENT,
        ViewGroup.LayoutParams.WRAP_CONTENT
    );
    forceLp.rightMargin = gap;
    rightButtons.addView(cancel, cancelLp);
    rightButtons.addView(forceRefresh, forceLp);
    rightButtons.addView(save);

    LinearLayout.LayoutParams exitLp = new LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.WRAP_CONTENT,
        ViewGroup.LayoutParams.WRAP_CONTENT
    );
    buttons.addView(exit, exitLp);
    buttons.addView(new android.widget.Space(this), new LinearLayout.LayoutParams(0, 0, 1));
    buttons.addView(rightButtons);

    card.addView(header);
    card.addView(linkLabel);
    card.addView(linkInput, fieldLp());
    card.addView(presets);
    card.addView(reloadLabel);
    card.addView(reloadHoursInput, fieldLp());
    card.addView(hint);
    card.addView(buttons);

    ScrollView scroll = new ScrollView(this);
    scroll.setFillViewport(false);
    scroll.addView(card, new ViewGroup.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.WRAP_CONTENT
    ));

    FrameLayout overlay = new FrameLayout(this);
    overlay.setBackgroundColor(0xCC020617);
    overlay.setOnClickListener(v -> finish());

    int maxWidth = dp(720);
    int screenWidth = getResources().getDisplayMetrics().widthPixels;
    int cardWidth = Math.min(maxWidth, screenWidth - dp(48));
    FrameLayout.LayoutParams cardLp = new FrameLayout.LayoutParams(
        cardWidth,
        ViewGroup.LayoutParams.WRAP_CONTENT,
        Gravity.CENTER
    );
    scroll.setOnClickListener(v -> { /* keep panel open */ });
    overlay.addView(scroll, cardLp);

    setContentView(overlay);
    markActivePreset();
  }

  private void loadShortcutButtons() {
    shortcutButtons.clear();
    try (InputStream in = getAssets().open("shortcut-buttons.json");
         BufferedReader reader = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8))) {
      StringBuilder sb = new StringBuilder();
      String line;
      while ((line = reader.readLine()) != null) {
        sb.append(line);
      }
      JSONObject root = new JSONObject(sb.toString());
      String origin = root.optString("defaultOrigin", "").trim();
      if (!origin.isEmpty()) defaultOrigin = origin;
      JSONArray buttons = root.optJSONArray("buttons");
      if (buttons == null) return;
      for (int i = 0; i < buttons.length(); i++) {
        JSONObject item = buttons.optJSONObject(i);
        if (item == null) continue;
        String name = item.optString("name", item.optString("label", "")).trim();
        String link = item.optString("link", item.optString("path", "")).trim();
        if (!name.isEmpty() && !link.isEmpty()) {
          shortcutButtons.add(new ShortcutButton(name, link));
        }
      }
    } catch (Exception ignored) {
      // Keep empty shortcuts if asset missing/invalid.
    }
  }

  private String resolveShortcutLink(String link) {
    String value = String.valueOf(link == null ? "" : link).trim();
    if (value.regionMatches(true, 0, "http://", 0, 7)
        || value.regionMatches(true, 0, "https://", 0, 8)) {
      return value;
    }
    return originFromLink() + value;
  }

  private String presetMatchKey(String link) {
    String value = String.valueOf(link == null ? "" : link).trim();
    if (value.regionMatches(true, 0, "http://", 0, 7)
        || value.regionMatches(true, 0, "https://", 0, 8)) {
      try {
        Uri uri = Uri.parse(value);
        String path = uri.getPath() == null ? "" : uri.getPath();
        String query = uri.getQuery();
        return (query == null || query.isEmpty())
            ? path.toLowerCase()
            : (path + "?" + query).toLowerCase();
      } catch (Exception e) {
        return value.toLowerCase();
      }
    }
    return value.toLowerCase();
  }

  private Button presetButton(String label, String link) {
    Button button = new Button(this);
    button.setText(label);
    button.setAllCaps(false);
    button.setTextColor(Color.WHITE);
    button.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
    button.setBackground(rounded(0xFF1E293B, dp(999)));
    button.setPadding(dp(8), dp(8), dp(8), dp(8));
    button.setOnClickListener(v -> {
      linkInput.setText(resolveShortcutLink(link));
      markActivePreset();
    });
    return button;
  }

  private void markActivePreset() {
    String current = linkInput.getText().toString().trim().toLowerCase();
    for (int i = 0; i < presetButtons.size(); i++) {
      String key = presetMatchKeys.get(i);
      boolean active = !key.isEmpty() && current.contains(key);
      applyPresetStyle(presetButtons.get(i), active);
    }
  }

  private void applyPresetStyle(Button button, boolean active) {
    if (active) {
      GradientDrawable bg = rounded(0xFF166534, dp(999));
      bg.setStroke(dp(1), 0xFF22C55E);
      button.setBackground(bg);
    } else {
      GradientDrawable bg = rounded(0xFF1E293B, dp(999));
      bg.setStroke(dp(1), 0xFF334155);
      button.setBackground(bg);
    }
  }

  private String originFromLink() {
    try {
      Uri uri = Uri.parse(linkInput.getText().toString().trim());
      String scheme = uri.getScheme();
      String host = uri.getHost();
      int port = uri.getPort();
      if (scheme == null || host == null) return defaultOrigin;
      if (port > 0) return scheme + "://" + host + ":" + port;
      return scheme + "://" + host;
    } catch (Exception e) {
      return defaultOrigin;
    }
  }

  private TextView label(String text) {
    TextView view = new TextView(this);
    view.setText(text);
    view.setTextColor(0xFFCBD5E1);
    view.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
    view.setTypeface(view.getTypeface(), android.graphics.Typeface.BOLD);
    view.setPadding(0, 0, 0, dp(6));
    return view;
  }

  private EditText input(String value, String hint, int inputType) {
    EditText edit = new EditText(this);
    edit.setText(value);
    edit.setHint(hint);
    edit.setSingleLine(true);
    edit.setInputType(inputType);
    edit.setTextColor(0xFF0F172A);
    edit.setHintTextColor(0xFF94A3B8);
    edit.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
    edit.setPadding(dp(12), dp(12), dp(12), dp(12));
    edit.setBackground(rounded(0xFFFFFFFF, dp(10)));
    return edit;
  }

  private Button actionButton(String text, int color) {
    Button button = new Button(this);
    button.setText(text);
    button.setAllCaps(false);
    button.setTextColor(Color.WHITE);
    button.setBackground(rounded(color, dp(10)));
    button.setMinWidth(dp(96));
    button.setPadding(dp(16), dp(10), dp(16), dp(10));
    return button;
  }

  private LinearLayout.LayoutParams fieldLp() {
    return new LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.WRAP_CONTENT
    );
  }

  private ImageView wiseIcon() {
    ImageView view = new ImageView(this);
    view.setScaleType(ImageView.ScaleType.FIT_CENTER);
    int size = dp(36);
    Bitmap bitmap = loadBrandingBitmap(size);
    if (bitmap != null) {
      view.setImageBitmap(bitmap);
    } else {
      view.setImageResource(R.mipmap.ic_launcher);
    }
    return view;
  }

  private Bitmap loadBrandingBitmap(int size) {
    Bitmap png = decodeAssetPng("WiseSystem_icon.png", size);
    if (png != null) {
      return png;
    }
    try {
      SVG svg = SVG.getFromAsset(getAssets(), "WiseSystem_icon.svg");
      svg.setDocumentWidth(size);
      svg.setDocumentHeight(size);
      Bitmap bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
      svg.renderToCanvas(new Canvas(bitmap));
      return bitmap;
    } catch (Exception ignored) {
      return null;
    }
  }

  private Bitmap decodeAssetPng(String assetName, int size) {
    try (InputStream stream = getAssets().open(assetName)) {
      Bitmap raw = BitmapFactory.decodeStream(stream);
      if (raw == null) {
        return null;
      }
      if (raw.getWidth() == size && raw.getHeight() == size) {
        return raw;
      }
      Bitmap scaled = Bitmap.createScaledBitmap(raw, size, size, true);
      if (scaled != raw) {
        raw.recycle();
      }
      return scaled;
    } catch (Exception ignored) {
      return null;
    }
  }

  private int dp(int value) {
    return Math.round(TypedValue.applyDimension(
        TypedValue.COMPLEX_UNIT_DIP,
        value,
        getResources().getDisplayMetrics()
    ));
  }

  private GradientDrawable rounded(int color, int radius) {
    GradientDrawable drawable = new GradientDrawable();
    drawable.setColor(color);
    drawable.setCornerRadius(radius);
    return drawable;
  }

  private GradientDrawable gradient(int top, int bottom) {
    GradientDrawable drawable = new GradientDrawable(
        GradientDrawable.Orientation.TOP_BOTTOM,
        new int[]{top, bottom}
    );
    drawable.setCornerRadius(dp(14));
    return drawable;
  }

  private String appVersionName() {
    try {
      return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
    } catch (Exception e) {
      return "?";
    }
  }

  private void saveConfig() {
    saveConfigWithLink(linkInput.getText().toString().trim());
  }

  /** 不重装 APK：给 link 加 _v 时间戳，迫使 WebView 放弃旧文档缓存 */
  private void forceRefreshAndSave() {
    String raw = linkInput.getText().toString().trim();
    if (raw.isEmpty()) {
      Toast.makeText(this, "Link is required", Toast.LENGTH_SHORT).show();
      return;
    }
    try {
      String stamped = raw.replaceAll("([?&])_v=[^&]*", "$1");
      stamped = stamped.replaceAll("[?&]$", "");
      String token = "_v=" + System.currentTimeMillis();
      stamped = stamped.contains("?") ? stamped + "&" + token : stamped + "?" + token;
      String next = DisplayUrl.withPlayerFlag(stamped);
      linkInput.setText(next);
      saveConfigWithLink(next);
    } catch (Exception e) {
      Toast.makeText(this, "Link must be a valid URL", Toast.LENGTH_SHORT).show();
    }
  }

  private void saveConfigWithLink(String link) {
    if (link == null || link.isEmpty()) {
      Toast.makeText(this, "Link is required", Toast.LENGTH_SHORT).show();
      return;
    }

    int reloadHours = 0;
    try {
      reloadHours = Integer.parseInt(reloadHoursInput.getText().toString().trim());
    } catch (NumberFormatException ignored) {
      Toast.makeText(this, "Reload hours must be a number", Toast.LENGTH_SHORT).show();
      return;
    }

    try {
      JSONObject config = new JSONObject();
      config.put("link", link);
      config.put("reloadHours", reloadHours);
      configStore.save(config);
      setResult(RESULT_OK);
      finish();
    } catch (Exception e) {
      Toast.makeText(this, "Save failed", Toast.LENGTH_SHORT).show();
    }
  }
}
