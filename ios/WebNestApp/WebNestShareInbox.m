#import <React/RCTBridgeModule.h>

// Links saved by the "Add to WebNest" Share Extension wait in the App Group's shared
// defaults until the app opens. JS (src/services/shareIntake.ts) takes and adds them.
static NSString *const kAppGroup = @"group.ing.webnest";
static NSString *const kPendingKey = @"pendingSharedLinks";

@interface WebNestShareInbox : NSObject <RCTBridgeModule>
@end

@implementation WebNestShareInbox

RCT_EXPORT_MODULE(WebNestShareInbox);

+ (BOOL)requiresMainQueueSetup
{
  return NO;
}

RCT_EXPORT_METHOD(takePending:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  NSUserDefaults *defaults = [[NSUserDefaults alloc] initWithSuiteName:kAppGroup];
  NSArray *pending = [defaults arrayForKey:kPendingKey] ?: @[];
  [defaults removeObjectForKey:kPendingKey];
  NSMutableArray<NSString *> *links = [NSMutableArray array];
  for (id item in pending) {
    if ([item isKindOfClass:[NSString class]]) {
      [links addObject:item];
    }
  }
  resolve(links);
}

@end
