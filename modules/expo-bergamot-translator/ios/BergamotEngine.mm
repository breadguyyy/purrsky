#import "BergamotEngine.h"

#include <exception>
#include <string>
#include <vector>

#include "engine.h"

@implementation BergamotEngine {
  bergamot::Engine _engine;
}

- (nullable NSArray<NSString *> *)translate:(NSArray<NSString *> *)sentences
                                      paths:(NSArray<NSString *> *)paths
                                      error:(NSError **)error {
  std::vector<bergamot::ModelFiles> route;
  for (NSUInteger i = 0; i + 3 < paths.count; i += 4) {
    route.push_back({paths[i].fileSystemRepresentation,
                     paths[i + 1].fileSystemRepresentation,
                     paths[i + 2].fileSystemRepresentation,
                     paths[i + 3].fileSystemRepresentation});
  }
  std::vector<std::string> sources;
  sources.reserve(sentences.count);
  for (NSString *sentence in sentences) {
    // Null for a string with half an emoji in it.
    const char *text = sentence.UTF8String;
    sources.push_back(text ? text : "");
  }

  try {
    const std::vector<std::string> translated =
        _engine.translate(route, sources);
    NSMutableArray<NSString *> *result =
        [NSMutableArray arrayWithCapacity:translated.size()];
    for (const std::string &text : translated) {
      [result addObject:[[NSString alloc] initWithBytes:text.data()
                                                 length:text.size()
                                               encoding:NSUTF8StringEncoding]
                            ?: @""];
    }
    return result;
  } catch (const std::exception &e) {
    if (error) {
      *error = [NSError
          errorWithDomain:@"ExpoBergamotTranslator"
                     code:0
                 userInfo:@{NSLocalizedDescriptionKey : @(e.what()) ?: @""}];
    }
    return nil;
  }
}

- (void)unload {
  _engine.unload();
}

@end
