#pragma once

// Stands in for ssplit-cpp, the sentence splitter Bergamot is written against.
// The engine is handed one sentence at a time (see engine.h), so what is left
// to do here is to pass each one through whole.

#include <string>
#include <string_view>

namespace ug {
namespace ssplit {

class SentenceSplitter {
 public:
  void load(const std::string&) {}
  void loadFromSerialized(std::string_view) {}
};

class SentenceStream {
 public:
  enum class splitmode {
    one_sentence_per_line,
    one_paragraph_per_line,
    wrapped_text
  };

  SentenceStream(std::string_view text, const SentenceSplitter&, splitmode)
      : text_(text) {}

  bool operator>>(std::string_view& sentence) {
    if (text_.empty()) return false;
    sentence = text_;
    text_ = {};
    return true;
  }

 private:
  std::string_view text_;
};

}  // namespace ssplit
}  // namespace ug
