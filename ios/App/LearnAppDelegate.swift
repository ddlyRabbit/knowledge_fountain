import UIKit

@main
final class LearnAppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?
    func application(_ application: UIApplication,
                     didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        let window = UIWindow(frame: UIScreen.main.bounds)
        window.rootViewController = LearnWebController()
        window.makeKeyAndVisible()
        self.window = window
        if let item=launchOptions?[.shortcutItem] as? UIApplicationShortcutItem,NativeQuickNoteQueue.shared.receive(item){return false}
        return true
    }
    func application(_ application:UIApplication,performActionFor shortcutItem:UIApplicationShortcutItem,completionHandler:@escaping(Bool)->Void){
        completionHandler(NativeQuickNoteQueue.shared.receive(shortcutItem))
    }
    func application(_ app: UIApplication, open url: URL, options: [UIApplication.OpenURLOptionsKey: Any] = [:]) -> Bool {
        (window?.rootViewController as? LearnWebController)?.handleProviderCallback(url) ?? false
    }
}
