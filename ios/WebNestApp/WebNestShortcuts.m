#import <React/RCTBridgeModule.h>

// Exposes WebNestShortcuts.swift (home screen widget data, quick actions and Shortcuts
// links) to JS as NativeModules.WebNestShortcuts. See src/services/homeShortcuts.ts.
@interface RCT_EXTERN_MODULE(WebNestShortcuts, NSObject)

RCT_EXTERN_METHOD(sync:(NSDictionary *)payload
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

RCT_EXTERN_METHOD(takePendingOpen:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

RCT_EXTERN_METHOD(saveIconToPhotos:(NSDictionary *)app
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

// Separate sign-ins per app. See src/services/webSessions.ts.
RCT_EXTERN_METHOD(isWebSessionSupported:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

RCT_EXTERN_METHOD(setNextWebSession:(NSString *)sessionId
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

RCT_EXTERN_METHOD(deleteWebSessions:(NSArray *)sessionIds
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

@end
