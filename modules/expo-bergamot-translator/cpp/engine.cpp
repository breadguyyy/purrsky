#include "engine.h"

#include <pthread.h>

#include <cstdio>
#include <exception>
#include <functional>
#include <stdexcept>

#include "common/logging.h"
#include "translator/service.h"

namespace bergamot {

namespace {

using marian::bergamot::AlignedMemory;
using marian::bergamot::BlockingService;
using marian::bergamot::MemoryBundle;
using marian::bergamot::Response;
using marian::bergamot::ResponseOptions;
using marian::bergamot::TranslationModel;

/// Enough for one pair by way of English.
constexpr size_t kMaxLoadedModels = 2;

constexpr size_t kModelAlignment = 256;
constexpr size_t kFileAlignment = 64;

/// Marian expects a desktop's 8 MB. Threads get 512 KB on iOS, 1 MB on Android.
constexpr size_t kStackSize = 8 * 1024 * 1024;

AlignedMemory readFile(const std::string& path, size_t alignment) {
  std::unique_ptr<FILE, int (*)(FILE*)> file(std::fopen(path.c_str(), "rb"),
                                             &std::fclose);
  if (!file) throw std::runtime_error("Cannot open " + path);
  std::fseek(file.get(), 0, SEEK_END);
  const long size = std::ftell(file.get());
  std::rewind(file.get());
  if (size <= 0) throw std::runtime_error("Empty file " + path);
  AlignedMemory memory(static_cast<size_t>(size), alignment);
  if (std::fread(memory.begin(), 1, memory.size(), file.get()) !=
      memory.size()) {
    throw std::runtime_error("Cannot read " + path);
  }
  return memory;
}

std::string yamlString(const std::string& value) {
  std::string quoted = "'";
  for (char c : value) {
    quoted += c;
    if (c == '\'') quoted += c;
  }
  return quoted + "'";
}

std::shared_ptr<TranslationModel> loadModel(const ModelFiles& files) {
  MemoryBundle bundle;
  bundle.models.push_back(readFile(files.model, kModelAlignment));
  bundle.shortlist = readFile(files.lex, kFileAlignment);
  auto source = std::make_shared<AlignedMemory>(
      readFile(files.sourceVocab, kFileAlignment));
  bundle.vocabs.push_back(source);
  bundle.vocabs.push_back(files.targetVocab == files.sourceVocab
                              ? source
                              : std::make_shared<AlignedMemory>(readFile(
                                    files.targetVocab, kFileAlignment)));

  // The options Firefox and our web worker set. The vocabularies are read from
  // the bundle, but Marian also indexes the list of their paths.
  const std::string config =
      "beam-size: 1\n"
      "normalize: 1.0\n"
      "word-penalty: 0\n"
      "max-length-break: 128\n"
      "mini-batch-words: 1024\n"
      "workspace: 128\n"
      "max-length-factor: 2.0\n"
      "skip-cost: true\n"
      "cpu-threads: 0\n"
      "quiet: true\n"
      "quiet-translation: true\n"
      "gemm-precision: int8shiftAlphaAll\n"
      "alignment: soft\n"
      "vocabs:\n"
      "  - " + yamlString(files.sourceVocab) + "\n"
      "  - " + yamlString(files.targetVocab) + "\n";
  return std::make_shared<TranslationModel>(config, std::move(bundle));
}

BlockingService::Config serviceConfig() {
  BlockingService::Config config;
  config.cacheSize = 0;
  config.logger.level = "off";
  return config;
}

/// Runs `work` on a thread with a large enough stack, and waits for it.
void runWithLargeStack(const std::function<void()>& work) {
  struct Task {
    const std::function<void()>& work;
    std::exception_ptr error;
  } task{work, nullptr};

  pthread_attr_t attributes;
  pthread_attr_init(&attributes);
  pthread_attr_setstacksize(&attributes, kStackSize);
  pthread_t thread;
  const int result = pthread_create(
      &thread, &attributes,
      [](void* argument) -> void* {
        auto* task = static_cast<Task*>(argument);
        try {
          task->work();
        } catch (...) {
          task->error = std::current_exception();
        }
        return nullptr;
      },
      &task);
  pthread_attr_destroy(&attributes);
  if (result != 0) throw std::runtime_error("Cannot start a thread");
  pthread_join(thread, nullptr);
  if (task.error) std::rethrow_exception(task.error);
}

}  // namespace

struct Engine::State {
  struct LoadedModel {
    std::string path;
    std::shared_ptr<TranslationModel> model;
  };

  BlockingService service{serviceConfig()};
  /// Least recently used first.
  std::list<LoadedModel> models;

  /// Loads what `route` needs and leaves it at the recent end of `models`.
  std::vector<std::shared_ptr<TranslationModel>> load(
      const std::vector<ModelFiles>& route) {
    size_t missing = 0;
    for (const ModelFiles& files : route) {
      auto it = find(files.model);
      if (it == models.end()) {
        missing++;
      } else {
        models.splice(models.end(), models, it);
      }
    }
    // Before loading, so that three models are never in memory at once.
    while (!models.empty() && models.size() + missing > kMaxLoadedModels) {
      models.pop_front();
    }
    std::vector<std::shared_ptr<TranslationModel>> result;
    for (const ModelFiles& files : route) {
      auto it = find(files.model);
      if (it == models.end()) {
        it = models.insert(models.end(), {files.model, loadModel(files)});
      }
      result.push_back(it->model);
    }
    return result;
  }

  std::list<LoadedModel>::iterator find(const std::string& path) {
    auto it = models.begin();
    while (it != models.end() && it->path != path) ++it;
    return it;
  }
};

Engine::Engine() {
  // Marian ends the process on an error otherwise.
  marian::setThrowExceptionOnAbort(true);
}

Engine::~Engine() = default;

std::vector<std::string> Engine::translate(
    const std::vector<ModelFiles>& route,
    const std::vector<std::string>& sentences) {
  if (route.empty() || route.size() > kMaxLoadedModels) {
    throw std::runtime_error("A route is one or two models");
  }
  std::lock_guard<std::mutex> lock(mutex_);
  std::vector<std::string> translated;
  try {
    runWithLargeStack([&] {
      if (!state_) state_ = std::make_unique<State>();
      const auto models = state_->load(route);

      ResponseOptions options;
      options.qualityScores = false;
      options.alignment = false;
      options.HTML = false;
      const std::vector<ResponseOptions> optionList(sentences.size(), options);
      std::vector<std::string> sources = sentences;
      const std::vector<Response> responses =
          models.size() == 1
              ? state_->service.translateMultiple(models[0], std::move(sources),
                                                  optionList)
              : state_->service.pivotMultiple(
                    models[0], models[1], std::move(sources), optionList);
      translated.reserve(responses.size());
      for (const Response& response : responses) {
        translated.push_back(response.target.text);
      }
    });
  } catch (...) {
    // Requests may be left in the service's queue; start over next time.
    state_.reset();
    throw;
  }
  return translated;
}

void Engine::unload() {
  std::lock_guard<std::mutex> lock(mutex_);
  state_.reset();
}

}  // namespace bergamot
