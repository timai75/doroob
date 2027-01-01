#if DEBUG
import WebKit

/// للفحص الآلي على المحاكي فقط (ios/ci/selftest.js)، ولا يدخل نسخة المتجر.
enum SelfTest {
    static var background = 0, lines = ""
    static func save() {
        let f = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("selftest.txt")
        try? "\(lines)\nBACKGROUND_POINTS \(background)\n".write(to: f, atomically: true, encoding: .utf8)
    }
    static func run(_ w: WKWebView) {
        guard let p = ProcessInfo.processInfo.environment["SELFTEST"], let s = try? String(contentsOfFile: p, encoding: .utf8) else { return }
        Task { @MainActor in
            do { lines = try await w.callAsyncJavaScript(s, contentWorld: .page) as? String ?? "no result" } catch { lines = "FAIL script \(error)" }
            save()
        }
    }
}
#endif
