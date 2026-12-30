package expo.modules.bergamottranslator

import android.os.Build

/** The C++ engine in `cpp/engine.h`. One per process: it can hold hundreds of megabytes. */
object BergamotEngine {
  /** False on 32-bit devices and before Android 9, which the library is not built for. */
  val isAvailable: Boolean by lazy {
    Build.VERSION.SDK_INT >= Build.VERSION_CODES.P &&
      try {
        System.loadLibrary("expobergamot")
        true
      } catch (_: UnsatisfiedLinkError) {
        false
      }
  }

  private val handle by lazy {
    check(isAvailable) { "The translation engine is not available on this device" }
    nativeCreate()
  }

  /** Blocks. `paths` holds model, lex, source vocab and target vocab for every step. */
  fun translate(
    paths: List<String>,
    sentences: List<String>,
  ): List<String> =
    nativeTranslate(
      handle,
      paths.map { it.toByteArray() }.toTypedArray(),
      sentences.map { it.toByteArray() }.toTypedArray(),
    ).map { String(it) }

  /** Blocks until a running translation is done. */
  fun unload() {
    if (isAvailable) nativeUnload(handle)
  }

  private external fun nativeCreate(): Long

  private external fun nativeTranslate(
    handle: Long,
    paths: Array<ByteArray>,
    sentences: Array<ByteArray>,
  ): Array<ByteArray>

  private external fun nativeUnload(handle: Long)
}
