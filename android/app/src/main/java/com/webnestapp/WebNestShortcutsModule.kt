package com.webnestapp

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ShortcutManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Typeface
import android.net.Uri
import android.os.Build
import android.os.PersistableBundle
import android.util.Base64
import androidx.core.content.ContextCompat
import androidx.core.content.pm.ShortcutInfoCompat
import androidx.core.content.pm.ShortcutManagerCompat
import androidx.core.graphics.drawable.IconCompat
import androidx.webkit.ProfileStore
import androidx.webkit.WebViewFeature
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.UiThreadUtil
import com.facebook.react.bridge.ReadableMap
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

/**
 * Home screen shortcuts for saved apps (src/services/homeShortcuts.ts):
 * - pin(): asks the launcher to add a shortcut with the app's icon and name to the home screen.
 * - sync(): keeps pinned shortcuts in step with the Nest (renamed, new icon, moved to Trash,
 *   restored) and sets the long-press shortcuts on the WebNest icon to the most-used apps.
 * Every shortcut opens webnest://open?id=…, which the JS side turns into that app.
 */
class WebNestShortcutsModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

  private data class ShortcutApp(
      val id: String,
      val name: String,
      val link: String,
      val iconUri: String?,
      val fillsTile: Boolean,
      val letter: String,
      val tileColor: Int,
      val letterColor: Int,
      val trash: Boolean,
  ) {
    /** Changes whenever what the shortcut shows or opens changes. */
    val signature: String
      get() = listOf(name, link, iconUri, fillsTile, letter, tileColor).joinToString("|")
  }

  private val executor = Executors.newSingleThreadExecutor()
  private var pinReceiverRegistered = false

  private val pinReceiver =
      object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
          val id = intent.getStringExtra(EXTRA_ID) ?: return
          if (reactContext.hasActiveReactInstance()) {
            reactContext.emitDeviceEvent(
                PINNED_EVENT, Arguments.createMap().apply { putString("id", id) })
          }
        }
      }

  override fun getName(): String = NAME

  override fun invalidate() {
    if (pinReceiverRegistered) {
      try {
        reactContext.unregisterReceiver(pinReceiver)
      } catch (_: IllegalArgumentException) {}
      pinReceiverRegistered = false
    }
    executor.shutdown()
    super.invalidate()
  }

  // --- Separate sign-ins per app (src/services/webSessions.ts) ---
  // An app with its own session uses its own WebView profile (cookies and site data).
  // The profile has to be set on a WebView before it does anything else, so JS names it
  // here first and the patched react-native-webview applies it when it creates the next
  // WebView (see patches/react-native-webview+*.patch). A system property carries the
  // name so the app and the library need no compile-time link to each other.

  private fun webSessionsSupported(): Boolean =
      try {
        WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)
      } catch (e: Throwable) {
        false
      }

  @ReactMethod
  fun isWebSessionSupported(promise: Promise) {
    promise.resolve(webSessionsSupported())
  }

  @ReactMethod
  fun setNextWebSession(sessionId: String?, promise: Promise) {
    if (sessionId.isNullOrEmpty()) {
      System.clearProperty(WEB_SESSION_PROPERTY)
    } else {
      System.setProperty(WEB_SESSION_PROPERTY, sessionId)
    }
    promise.resolve(null)
  }

  @ReactMethod
  fun deleteWebSessions(sessionIds: ReadableArray, promise: Promise) {
    val names = (0 until sessionIds.size()).mapNotNull { sessionIds.getString(it) }
    UiThreadUtil.runOnUiThread {
      if (webSessionsSupported()) {
        for (name in names) {
          try {
            ProfileStore.getInstance().deleteProfile(name)
          } catch (e: Throwable) {
            // Still open in a WebView, or never created: nothing to erase now.
          }
        }
      }
      promise.resolve(null)
    }
  }

  @ReactMethod
  fun isPinSupported(promise: Promise) {
    promise.resolve(ShortcutManagerCompat.isRequestPinShortcutSupported(reactContext))
  }

  @ReactMethod
  fun pin(map: ReadableMap, promise: Promise) {
    val app = parseApp(map)
    if (app == null) {
      promise.resolve("unsupported")
      return
    }
    executor.execute {
      try {
        if (!ShortcutManagerCompat.isRequestPinShortcutSupported(reactContext)) {
          promise.resolve("unsupported")
          return@execute
        }
        // A shortcut for an app that was in Trash earlier is disabled; turn it back on first.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          shortcutManager()?.enableShortcuts(listOf(app.id))
        }
        registerPinReceiver()
        val callback =
            PendingIntent.getBroadcast(
                reactContext,
                app.id.hashCode(),
                Intent(ACTION_PINNED).setPackage(reactContext.packageName).putExtra(EXTRA_ID, app.id),
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
            )
        val requested =
            ShortcutManagerCompat.requestPinShortcut(
                reactContext, buildShortcut(app, 0), callback.intentSender)
        promise.resolve(if (requested) "requested" else "unsupported")
      } catch (error: Exception) {
        promise.reject("pin_failed", error.message, error)
      }
    }
  }

  @ReactMethod
  fun sync(payload: ReadableMap, promise: Promise) {
    val appList = payload.getArray("apps")
    val apps = mutableMapOf<String, ShortcutApp>()
    if (appList != null) {
      for (index in 0 until appList.size()) {
        appList.getMap(index)?.let(::parseApp)?.let { apps[it.id] = it }
      }
    }
    val quickIds = mutableListOf<String>()
    payload.getArray("quickActionIds")?.let { ids ->
      for (index in 0 until ids.size()) {
        ids.getString(index)?.let(quickIds::add)
      }
    }

    executor.execute {
      try {
        syncPinned(apps)
        syncQuickActions(quickIds.mapNotNull { apps[it] }.filter { !it.trash })
        promise.resolve(null)
      } catch (error: Exception) {
        promise.reject("sync_failed", error.message, error)
      }
    }
  }

  private fun syncPinned(apps: Map<String, ShortcutApp>) {
    // Before Android 8 pinned shortcuts can't be read back or changed.
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
      return
    }
    val manager = shortcutManager() ?: return
    val toDisable = mutableListOf<String>()
    val toEnable = mutableListOf<String>()
    val toUpdate = mutableListOf<ShortcutApp>()

    for (shortcut in manager.pinnedShortcuts) {
      val app = apps[shortcut.id]
      if (app == null || app.trash) {
        if (shortcut.isEnabled) {
          toDisable.add(shortcut.id)
        }
        continue
      }
      if (!shortcut.isEnabled) {
        toEnable.add(shortcut.id)
      }
      if (shortcut.extras?.getString(EXTRA_SIGNATURE) != app.signature) {
        toUpdate.add(app)
      }
    }

    if (toDisable.isNotEmpty()) {
      manager.disableShortcuts(toDisable, "Removed from WebNest")
    }
    if (toEnable.isNotEmpty()) {
      manager.enableShortcuts(toEnable)
    }
    if (toUpdate.isNotEmpty()) {
      manager.updateShortcuts(toUpdate.map { buildShortcut(it, 0).toShortcutInfo() })
    }
  }

  /** The shortcuts shown when the WebNest icon is long-pressed. */
  private fun syncQuickActions(apps: List<ShortcutApp>) {
    val max = ShortcutManagerCompat.getMaxShortcutCountPerActivity(reactContext).coerceAtLeast(1)
    val shortcuts = apps.take(max).mapIndexed { rank, app -> buildShortcut(app, rank) }
    ShortcutManagerCompat.setDynamicShortcuts(reactContext, shortcuts)
  }

  private fun shortcutManager(): ShortcutManager? =
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N_MR1) {
        reactContext.getSystemService(ShortcutManager::class.java)
      } else {
        null
      }

  private fun registerPinReceiver() {
    if (pinReceiverRegistered) {
      return
    }
    ContextCompat.registerReceiver(
        reactContext,
        pinReceiver,
        IntentFilter(ACTION_PINNED),
        ContextCompat.RECEIVER_NOT_EXPORTED,
    )
    pinReceiverRegistered = true
  }

  private fun buildShortcut(app: ShortcutApp, rank: Int): ShortcutInfoCompat {
    val intent =
        Intent(Intent.ACTION_VIEW, Uri.parse(app.link), reactContext, MainActivity::class.java)
    val extras = PersistableBundle().apply { putString(EXTRA_SIGNATURE, app.signature) }
    return ShortcutInfoCompat.Builder(reactContext, app.id)
        .setShortLabel(app.name)
        .setLongLabel(app.name)
        .setIcon(IconCompat.createWithAdaptiveBitmap(renderIcon(app)))
        .setIntent(intent)
        .setActivity(ComponentName(reactContext, MainActivity::class.java))
        .setRank(rank)
        .setExtras(extras)
        .build()
  }

  // ---------------------------------------------------------------------------------------
  // The icon: drawn like the app's tile in the Nest (see src/components/SiteIcon.tsx)
  // ---------------------------------------------------------------------------------------

  /**
   * An adaptive icon is 108dp; the launcher's mask shows the middle 72dp. So the tile is
   * drawn into that middle part and the edges are filled with the tile's background.
   */
  private fun renderIcon(app: ShortcutApp): Bitmap {
    val bitmap = Bitmap.createBitmap(ICON_SIZE, ICON_SIZE, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    val source = app.iconUri?.let(::loadBitmap)

    if (source == null) {
      canvas.drawColor(app.tileColor)
      paint.color = app.letterColor
      paint.typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
      paint.textSize = SAFE_ZONE * 0.42f
      paint.textAlign = Paint.Align.CENTER
      val y = ICON_SIZE / 2f - (paint.descent() + paint.ascent()) / 2f
      canvas.drawText(app.letter, ICON_SIZE / 2f, y, paint)
      return bitmap
    }

    if (app.fillsTile) {
      // A solid square icon fills the visible tile; its corner colour fills the edges.
      canvas.drawColor(cornerColor(source))
      drawCentered(canvas, source, SAFE_ZONE.toFloat(), paint, crop = true)
    } else {
      canvas.drawColor(Color.WHITE)
      drawCentered(canvas, source, SAFE_ZONE * PADDED_SCALE, paint, crop = false)
    }
    source.recycle()
    return bitmap
  }

  private fun drawCentered(canvas: Canvas, source: Bitmap, box: Float, paint: Paint, crop: Boolean) {
    val scale =
        if (crop) {
          maxOf(box / source.width, box / source.height)
        } else {
          minOf(box / source.width, box / source.height)
        }
    val width = source.width * scale
    val height = source.height * scale
    val center = ICON_SIZE / 2f
    val target = RectF(center - width / 2, center - height / 2, center + width / 2, center + height / 2)
    val save = canvas.save()
    canvas.clipRect(center - box / 2, center - box / 2, center + box / 2, center + box / 2)
    canvas.drawBitmap(source, Rect(0, 0, source.width, source.height), target, paint)
    canvas.restoreToCount(save)
  }

  private fun cornerColor(source: Bitmap): Int {
    val pixel = source.getPixel(1.coerceAtMost(source.width - 1), 1.coerceAtMost(source.height - 1))
    return if (Color.alpha(pixel) < 250) Color.WHITE else pixel
  }

  private fun loadBitmap(uri: String): Bitmap? =
      try {
        when {
          uri.startsWith("http://", true) || uri.startsWith("https://", true) ->
              download(uri)?.use { BitmapFactory.decodeStream(it) }
          uri.startsWith("data:", true) -> {
            val data = Base64.decode(uri.substringAfter(","), Base64.DEFAULT)
            BitmapFactory.decodeByteArray(data, 0, data.size)
          }
          uri.startsWith("file://", true) -> BitmapFactory.decodeFile(Uri.parse(uri).path)
          uri.startsWith("/") -> BitmapFactory.decodeFile(uri)
          else ->
              reactContext.contentResolver.openInputStream(Uri.parse(uri))?.use {
                BitmapFactory.decodeStream(it)
              }
        }
      } catch (_: Exception) {
        null // SVG or unreadable icons fall back to the letter tile
      }

  private fun download(address: String, redirects: Int = 4): InputStream? {
    val connection = URL(address).openConnection() as HttpURLConnection
    connection.connectTimeout = TIMEOUT_MS
    connection.readTimeout = TIMEOUT_MS
    connection.instanceFollowRedirects = true
    val code = connection.responseCode
    if (code in 300..399 && redirects > 0) {
      // HttpURLConnection won't follow http <-> https redirects by itself.
      val next = connection.getHeaderField("Location") ?: return null
      connection.disconnect()
      return download(URL(URL(address), next).toString(), redirects - 1)
    }
    return if (code in 200..299) connection.inputStream else null
  }

  private fun parseApp(map: ReadableMap): ShortcutApp? {
    val id = map.getString("id") ?: return null
    val link = map.getString("link") ?: return null
    val name = map.getString("name")?.takeIf { it.isNotBlank() } ?: "WebNest"
    return ShortcutApp(
        id = id,
        name = name,
        link = link,
        iconUri = if (map.hasKey("iconUri") && !map.isNull("iconUri")) map.getString("iconUri") else null,
        fillsTile = map.getString("iconShape") == "full",
        letter = map.getString("letter") ?: name.take(1).uppercase(),
        tileColor = parseColor(map.getString("tileColor"), Color.parseColor("#6C4DFF")),
        letterColor = parseColor(map.getString("letterColor"), Color.WHITE),
        trash = map.hasKey("trash") && map.getBoolean("trash"),
    )
  }

  private fun parseColor(value: String?, fallback: Int): Int =
      try {
        if (value == null) fallback else Color.parseColor(value)
      } catch (_: IllegalArgumentException) {
        fallback
      }

  companion object {
    /** Read by the patched react-native-webview when it creates a WebView. */
    const val WEB_SESSION_PROPERTY = "webnest.webSession"
    const val NAME = "WebNestShortcuts"
    private const val PINNED_EVENT = "WebNestShortcutPinned"
    private const val ACTION_PINNED = "com.webnestapp.SHORTCUT_PINNED"
    private const val EXTRA_ID = "id"
    private const val EXTRA_SIGNATURE = "webnestSignature"
    private const val ICON_SIZE = 432 // 108dp at 4x
    private const val SAFE_ZONE = 288 // the 72dp the mask shows
    private const val PADDED_SCALE = 0.72f
    private const val TIMEOUT_MS = 8000
  }
}
