#pragma once

// The part of Bergamot the app uses. Free of Marian's headers, so that the
// Android and iOS glue can be compiled without its flags.

#include <list>
#include <memory>
#include <mutex>
#include <string>
#include <vector>

namespace bergamot {

/// Paths of one language direction's files.
struct ModelFiles {
  std::string model;
  std::string lex;
  std::string sourceVocab;
  /// The same path as `sourceVocab` when the two languages share one.
  std::string targetVocab;
};

class Engine {
 public:
  Engine();
  ~Engine();

  /// Translates each sentence with `route`: one model, or two when going by way
  /// of a third language. Loads the models that are not in memory yet. Blocks,
  /// and may be called from any thread. Throws std::exception.
  std::vector<std::string> translate(const std::vector<ModelFiles>& route,
                                     const std::vector<std::string>& sentences);

  /// Frees everything. The next translation loads it again.
  void unload();

 private:
  struct State;

  std::mutex mutex_;
  std::unique_ptr<State> state_;
};

}  // namespace bergamot
