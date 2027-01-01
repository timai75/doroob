import AVFoundation
import MessageUI
import UIKit
import WebKit

final class MapViewController: UIViewController, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler, MFMessageComposeViewControllerDelegate {
    private var web: WKWebView!
    private let holder = UIView()
    private let loc = Location()
    private let voice = AVSpeechSynthesizer()
    private lazy var ads = Ads(self)
    private var lastCrash = Date.distantPast
    private var oldBrightness: CGFloat?
    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(named: "Brand")
        let page = UIStackView(arrangedSubviews: [holder, ads.box])
        page.axis = .vertical
        page.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(page)
        let g = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([page.topAnchor.constraint(equalTo: g.topAnchor), page.bottomAnchor.constraint(equalTo: g.bottomAnchor), page.leadingAnchor.constraint(equalTo: g.leadingAnchor), page.trailingAnchor.constraint(equalTo: g.trailingAnchor)])
        loc.onFix = { [weak self] l in
            func v(_ x: Double, _ ok: Bool) -> String { ok ? "\(x)" : "null" }
            let c = l.coordinate
            self?.js("__fix(\(c.longitude),\(c.latitude),\(l.horizontalAccuracy),\(v(l.altitude, l.verticalAccuracy > 0)),\(v(l.speed, l.speed >= 0)),\(v(l.course, l.course >= 0)),\(l.timestamp.timeIntervalSince1970 * 1000))")
        }
        loc.onError = { [weak self] code in
            self?.js("__geoError(\(code))")
            if code == 1 { self?.askSettings() }
        }
        NotificationCenter.default.addObserver(self, selector: #selector(active), name: UIApplication.didBecomeActiveNotification, object: nil)
        load()
    }
    @objc private func active() { ads.resume() }

    private func load() {
        web?.removeFromSuperview()
        let c = WKWebViewConfiguration()
        c.setURLSchemeHandler(AppFiles(), forURLScheme: AppFiles.scheme)
        c.userContentController.add(self, name: "native")
        let bridge = try! String(contentsOf: Bundle.main.url(forResource: "Bridge", withExtension: "js")!, encoding: .utf8)
        c.userContentController.addUserScript(WKUserScript(source: bridge, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        web = WKWebView(frame: holder.bounds, configuration: c)
        web.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        web.isOpaque = false
        web.backgroundColor = UIColor(named: "Brand")
        web.scrollView.bounces = false
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.navigationDelegate = self
        web.uiDelegate = self
        holder.addSubview(web)
        web.load(URLRequest(url: AppFiles.home))
    }
    private func js(_ s: String) { web.evaluateJavaScript(s) }

    // الأوامر القادمة من الواجهة
    func userContentController(_ u: WKUserContentController, didReceive msg: WKScriptMessage) {
        guard msg.frameInfo.isMainFrame, let a = msg.body as? [Any], let f = a.first as? String else { return }
        let on = a.count > 1 && (a[1] as? Bool ?? false), text = a.count > 1 ? a[1] as? String ?? "" : ""
        switch f {
        case "geo": loc.setLive(on)
        case "startTrack": loc.startTrack(fresh: on)
        case "stopTrack": loc.stopTrack()
        case "speak": speak(text)
        case "hush": voice.stopSpeaking(at: .immediate)
        case "keepAwake": UIApplication.shared.isIdleTimerDisabled = on
        case "copy": UIPasteboard.general.string = text
        case "share": sheet(UIActivityViewController(activityItems: [text], applicationActivities: nil))
        case "saveFile": if a.count > 2, let body = a[2] as? String { save(text, body) }
        case "sms": if a.count > 2, let body = a[2] as? String { sms(text, body) }
        case "signal": beacon(on)
        case "ads": ads.show(on)
        case "openAdPrivacy": ads.privacyOptions()
        default: break
        }
    }
    // الأسئلة التي تحتاج جواباً فورياً تصل عبر prompt
    func webView(_ w: WKWebView, runJavaScriptTextInputPanelWithPrompt p: String, defaultText: String?, initiatedByFrame f: WKFrameInfo, completionHandler done: @escaping (String?) -> Void) {
        switch p {
        case "native:canSpeak": done(arabic == nil ? "0" : "1")
        case "native:adPrivacy": done(ads.hasPrivacyOptions ? "1" : "0")
        case "native:drainTrack": done(loc.drain())
        default: done(nil)
        }
    }

    private var arabic: AVSpeechSynthesisVoice? { AVSpeechSynthesisVoice(language: "ar-SA") ?? AVSpeechSynthesisVoice.speechVoices().first { $0.language.hasPrefix("ar") } }
    private func speak(_ t: String) {
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .voicePrompt, options: [.duckOthers, .interruptSpokenAudioAndMixWithOthers])
        voice.stopSpeaking(at: .immediate)
        let u = AVSpeechUtterance(string: t)
        u.voice = arabic
        voice.speak(u)
    }
    private func save(_ name: String, _ body: String) {
        let url = FileManager.default.temporaryDirectory.appendingPathComponent((name as NSString).lastPathComponent)
        do { try Data(body.utf8).write(to: url) } catch { return note("تعذّر حفظ الملف") }
        sheet(UIDocumentPickerViewController(forExporting: [url], asCopy: true))
    }
    private func sms(_ nums: String, _ body: String) {
        guard MFMessageComposeViewController.canSendText() else { return note("الرسائل غير متاحة على هذا الجهاز. استخدم «نسخ» أو «واتساب وغيره».") }
        let m = MFMessageComposeViewController()
        m.recipients = (try? JSONDecoder().decode([String].self, from: Data(nums.utf8))) ?? []
        m.body = body
        m.messageComposeDelegate = self
        sheet(m)
    }
    func messageComposeViewController(_ c: MFMessageComposeViewController, didFinishWith r: MessageComposeResult) {
        c.dismiss(animated: true) { if r == .failed { self.note("لم تُرسل الرسالة. ابحث عن إشارة أفضل ثم أعد المحاولة.") } }
    }
    /// أعلى سطوع أثناء إشارة الاستغاثة، وصوت لا يكتمه مفتاح الصامت.
    private func beacon(_ on: Bool) {
        if on {
            if oldBrightness == nil { oldBrightness = UIScreen.main.brightness }
            UIScreen.main.brightness = 1
            try? AVAudioSession.sharedInstance().setCategory(.playback)
        } else if let b = oldBrightness { UIScreen.main.brightness = b; oldBrightness = nil }
    }
    private func sheet(_ v: UIViewController) { if presentedViewController == nil { present(v, animated: true) } }
    private func note(_ t: String) { let a = UIAlertController(title: nil, message: t, preferredStyle: .alert); a.addAction(.init(title: "حسناً", style: .default)); sheet(a) }
    private func askSettings() {
        let a = UIAlertController(title: "الموقع غير مسموح", message: "اسمح بالموقع من إعدادات التطبيق لتعمل الملاحة والتسجيل.", preferredStyle: .alert)
        a.addAction(.init(title: "الإعدادات", style: .default) { _ in UIApplication.shared.open(URL(string: UIApplication.openSettingsURLString)!) })
        a.addAction(.init(title: "ليس الآن", style: .cancel))
        sheet(a)
    }

    // الروابط الخارجية والاتصال والرسائل تُفتح خارج التطبيق
    func webView(_ w: WKWebView, decidePolicyFor n: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let u = n.request.url, u.scheme != AppFiles.scheme, u.scheme != "about", u.scheme != "blob" else { return decisionHandler(.allow) }
        if ["https", "http", "tel", "sms", "mailto"].contains(u.scheme ?? "") { UIApplication.shared.open(u) }
        decisionHandler(.cancel)
    }
    func webView(_ w: WKWebView, createWebViewWith c: WKWebViewConfiguration, for n: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let u = n.request.url, u.scheme == "https" { UIApplication.shared.open(u) }
        return nil
    }
    func webViewWebContentProcessDidTerminate(_ w: WKWebView) {
        let again = -lastCrash.timeIntervalSinceNow < 120
        lastCrash = Date()
        if !again { return load() } // غالباً نقص ذاكرة عابر
        let a = UIAlertController(title: nil, message: "توقف عرض الخريطة. أغلق التطبيقات الأخرى ثم أعد المحاولة.", preferredStyle: .alert)
        a.addAction(.init(title: "إعادة المحاولة", style: .default) { _ in self.load() })
        sheet(a)
    }
    func webView(_ w: WKWebView, didFinish n: WKNavigation!) {
        #if DEBUG
        SelfTest.run(w)
        #endif
    }
}
