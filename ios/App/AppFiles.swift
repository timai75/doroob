import WebKit

/// يقدّم مجلد app/ المرفق في الحزمة على masalik://app/ فيعمل كل شيء بلا شبكة.
final class AppFiles: NSObject, WKURLSchemeHandler {
    static let scheme = "masalik", home = URL(string: "masalik://app/index.html")!
    private let root = Bundle.main.resourceURL!.appendingPathComponent("app").standardizedFileURL
    private let mime = ["html": "text/html; charset=utf-8", "js": "text/javascript; charset=utf-8", "css": "text/css; charset=utf-8", "json": "application/json; charset=utf-8", "png": "image/png", "woff2": "font/woff2"]
    private var active = Set<ObjectIdentifier>()

    func webView(_ w: WKWebView, start task: WKURLSchemeTask) {
        let id = ObjectIdentifier(task), url = task.request.url!
        active.insert(id)
        let file = root.appendingPathComponent(url.path).standardizedFileURL
        DispatchQueue.global(qos: .userInitiated).async {
            let data = file.path.hasPrefix(self.root.path + "/") ? try? Data(contentsOf: file, options: .mappedIfSafe) : nil
            DispatchQueue.main.async {
                guard self.active.remove(id) != nil else { return } // أُلغي الطلب
                let head = ["Content-Type": self.mime[file.pathExtension] ?? "application/octet-stream", "Content-Length": "\(data?.count ?? 0)", "Cache-Control": "no-cache"]
                task.didReceive(HTTPURLResponse(url: url, statusCode: data == nil ? 404 : 200, httpVersion: "HTTP/1.1", headerFields: head)!)
                task.didReceive(data ?? Data())
                task.didFinish()
            }
        }
    }
    func webView(_ w: WKWebView, stop task: WKURLSchemeTask) { active.remove(ObjectIdentifier(task)) }
}
