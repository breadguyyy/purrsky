package expo.modules.blueskyswissarmy.pixelartimage

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Rect
import android.net.Uri
import android.util.LruCache
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.views.ExpoView
import java.net.URL
import java.util.concurrent.Executors

class ExpoBlueskyPixelArtImageModule : Module() {
  override fun definition() =
    ModuleDefinition {
      Name("ExpoBlueskyPixelArtImage")

      View(PixelArtImageView::class) {
        Prop("uri") { view: PixelArtImageView, prop: String ->
          view.setUri(prop)
        }
      }
    }
}

/**
 * Renders sprite sheets and pixel art with nearest-neighbor sampling and no
 * bitmap interpolation so fractional scaling stays crisp on Android.
 */
class PixelArtImageView(
  context: Context,
  appContext: AppContext,
) : ExpoView(context, appContext) {
  companion object {
    private val bitmapCache = LruCache<String, Bitmap>(24)
    private val executor = Executors.newFixedThreadPool(2)
  }

  private val paint =
    Paint().apply {
      isFilterBitmap = false
      isAntiAlias = false
      isDither = false
    }
  private val destRect = Rect()
  private var currentUri: String = ""
  private var bitmap: Bitmap? = null

  init {
    setWillNotDraw(false)
  }

  fun setUri(uri: String) {
    if (uri == currentUri) return
    currentUri = uri

    if (uri.isEmpty()) {
      bitmap = null
      invalidate()
      return
    }

    val cached =
      synchronized(bitmapCache) {
        bitmapCache.get(uri)
      }
    if (cached != null && !cached.isRecycled) {
      bitmap = cached
      invalidate()
      return
    }

    bitmap = null
    invalidate()

    val appCtx = context.applicationContext
    executor.execute {
      val decoded = decodeBitmap(appCtx, uri)
      if (decoded != null) {
        synchronized(bitmapCache) {
          bitmapCache.put(uri, decoded)
        }
      }
      post {
        if (currentUri == uri) {
          bitmap = decoded
          invalidate()
        }
      }
    }
  }

  private fun decodeBitmap(
    ctx: Context,
    uri: String,
  ): Bitmap? {
    val opts = BitmapFactory.Options().apply { inScaled = false }
    return try {
      when {
        uri.startsWith("http://") || uri.startsWith("https://") -> {
          val connection =
            URL(uri).openConnection().apply {
              connectTimeout = 10_000
              readTimeout = 10_000
            }
          connection.getInputStream().use { stream ->
            BitmapFactory.decodeStream(stream, null, opts)
          }
        }
        uri.startsWith("file:///android_asset/") -> {
          val assetPath = uri.removePrefix("file:///android_asset/")
          ctx.assets.open(assetPath).use { stream ->
            BitmapFactory.decodeStream(stream, null, opts)
          }
        }
        uri.startsWith("file://") -> {
          val path = Uri.parse(uri).path ?: return null
          BitmapFactory.decodeFile(path, opts)
        }
        uri.startsWith("content://") -> {
          ctx.contentResolver.openInputStream(Uri.parse(uri))?.use { stream ->
            BitmapFactory.decodeStream(stream, null, opts)
          }
        }
        else -> {
          // React Native release APKs resolve require() assets to bare resource names.
          val resId =
            ctx.resources.getIdentifier(uri, "drawable", ctx.packageName).takeIf { it != 0 }
              ?: ctx.resources.getIdentifier(uri, "raw", ctx.packageName)
          if (resId == 0) return null
          ctx.resources.openRawResource(resId).use { stream ->
            BitmapFactory.decodeStream(stream, null, opts)
          }
        }
      }
    } catch (_: Throwable) {
      null
    }
  }

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    val bmp = bitmap ?: return
    if (bmp.isRecycled || width <= 0 || height <= 0) return
    destRect.set(0, 0, width, height)
    canvas.drawBitmap(bmp, null, destRect, paint)
  }
}
