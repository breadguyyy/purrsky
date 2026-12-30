#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

/// The C++ engine in `cpp/engine.h`, for Swift.
@interface BergamotEngine : NSObject

/// Blocks. `paths` holds model, lex, source vocab and target vocab for every
/// step of the route.
- (nullable NSArray<NSString *> *)translate:(NSArray<NSString *> *)sentences
                                      paths:(NSArray<NSString *> *)paths
                                      error:(NSError **)error;

/// Blocks until a running translation is done.
- (void)unload;

@end

NS_ASSUME_NONNULL_END
