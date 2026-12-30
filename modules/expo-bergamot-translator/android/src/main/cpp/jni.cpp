#include <jni.h>

#include <exception>
#include <string>
#include <vector>

#include "engine.h"

/*
 * Text crosses as UTF-8 byte arrays. JNI's own string functions use "modified"
 * UTF-8, which writes an emoji as two surrogates that the tokenizer cannot read.
 */

namespace {

std::string toString(JNIEnv* env, jbyteArray bytes) {
  std::string text(static_cast<size_t>(env->GetArrayLength(bytes)), '\0');
  env->GetByteArrayRegion(bytes, 0, static_cast<jsize>(text.size()),
                          reinterpret_cast<jbyte*>(&text[0]));
  return text;
}

std::vector<std::string> toStrings(JNIEnv* env, jobjectArray array) {
  const jsize length = env->GetArrayLength(array);
  std::vector<std::string> strings;
  strings.reserve(static_cast<size_t>(length));
  for (jsize i = 0; i < length; i++) {
    auto bytes = static_cast<jbyteArray>(env->GetObjectArrayElement(array, i));
    strings.push_back(toString(env, bytes));
    env->DeleteLocalRef(bytes);
  }
  return strings;
}

}  // namespace

extern "C" JNIEXPORT jlong JNICALL
Java_expo_modules_bergamottranslator_BergamotEngine_nativeCreate(JNIEnv*,
                                                                 jobject) {
  return reinterpret_cast<jlong>(new bergamot::Engine());
}

/** `paths` holds model, lex, source vocab and target vocab for every step. */
extern "C" JNIEXPORT jobjectArray JNICALL
Java_expo_modules_bergamottranslator_BergamotEngine_nativeTranslate(
    JNIEnv* env, jobject, jlong handle, jobjectArray paths,
    jobjectArray sentences) {
  std::vector<std::string> translated;
  try {
    const std::vector<std::string> files = toStrings(env, paths);
    std::vector<bergamot::ModelFiles> route;
    for (size_t i = 0; i + 3 < files.size(); i += 4) {
      route.push_back({files[i], files[i + 1], files[i + 2], files[i + 3]});
    }
    translated = reinterpret_cast<bergamot::Engine*>(handle)->translate(
        route, toStrings(env, sentences));
  } catch (const std::exception& e) {
    env->ThrowNew(env->FindClass("java/lang/RuntimeException"), e.what());
    return nullptr;
  }

  jobjectArray result =
      env->NewObjectArray(static_cast<jsize>(translated.size()),
                          env->FindClass("[B"), nullptr);
  for (size_t i = 0; result && i < translated.size(); i++) {
    const std::string& text = translated[i];
    jbyteArray bytes = env->NewByteArray(static_cast<jsize>(text.size()));
    if (!bytes) return nullptr;
    env->SetByteArrayRegion(bytes, 0, static_cast<jsize>(text.size()),
                            reinterpret_cast<const jbyte*>(text.data()));
    env->SetObjectArrayElement(result, static_cast<jsize>(i), bytes);
    env->DeleteLocalRef(bytes);
  }
  return result;
}

extern "C" JNIEXPORT void JNICALL
Java_expo_modules_bergamottranslator_BergamotEngine_nativeUnload(JNIEnv*,
                                                                 jobject,
                                                                 jlong handle) {
  reinterpret_cast<bergamot::Engine*>(handle)->unload();
}
