import GoogleMobileAds
import UIKit
import UserMessagingPlatform

/// بانر واحد أسفل الخريطة. يختفي أثناء الملاحة وفي صفحة الطوارئ، ولا يشغل مكاناً بلا شبكة.
final class Ads: NSObject, BannerViewDelegate {
    let box = UIStackView()
    private weak var vc: UIViewController?
    private var ad: BannerView?
    private var wanted = true, loaded = false, started = false
    private var tried = Date.distantPast

    init(_ vc: UIViewController) {
        self.vc = vc
        super.init()
        let t = UILabel() // يفصل الإعلان عن أزرار الخريطة
        t.text = "إعلان"; t.font = .systemFont(ofSize: 11); t.textColor = UIColor(red: 0.36, green: 0.32, blue: 0.28, alpha: 1)
        box.axis = .vertical; box.alignment = .center; box.spacing = 3; box.isHidden = true
        box.backgroundColor = UIColor(red: 0.95, green: 0.94, blue: 0.91, alpha: 1)
        box.isLayoutMarginsRelativeArrangement = true; box.layoutMargins = .init(top: 3, left: 0, bottom: 0, right: 0)
        box.addArrangedSubview(t)
    }

    /// يُستدعى عند كل عودة للتطبيق: الموافقة أولاً حيث تلزم، ثم التحميل.
    func resume() {
        guard let vc else { return }
        if started { load(); return }
        ConsentInformation.shared.requestConsentInfoUpdate(with: RequestParameters()) { e in
            NSLog("MasalikAds consent %@ canRequest=%d", e?.localizedDescription ?? "ok", ConsentInformation.shared.canRequestAds ? 1 : 0)
            ConsentForm.loadAndPresentIfRequired(from: vc) { _ in self.start() }
        }
    }
    private func start() {
        guard !started, ConsentInformation.shared.canRequestAds else { return }
        started = true
        // رقابة أبوية لكل المستخدمين: «لجميع الأعمار» ومعاملة الأطفال، بلا إعلانات مخصصة.
        let c = MobileAds.shared.requestConfiguration
        c.maxAdContentRating = .general
        c.tagForChildDirectedTreatment = true
        MobileAds.shared.start { _ in DispatchQueue.main.async { self.load() } }
    }
    private func load() {
        guard let vc, wanted, !loaded, -tried.timeIntervalSinceNow > 60 else { return }
        let width = vc.view.bounds.inset(by: vc.view.safeAreaInsets).width
        guard width > 0 else { return }
        tried = Date()
        if ad == nil {
            let b = BannerView(adSize: currentOrientationAnchoredAdaptiveBanner(width: width))
            b.adUnitID = Bundle.main.object(forInfoDictionaryKey: "AdMobBannerID") as? String
            b.rootViewController = vc
            b.delegate = self
            NSLayoutConstraint.activate([b.widthAnchor.constraint(equalToConstant: b.adSize.size.width), b.heightAnchor.constraint(equalToConstant: b.adSize.size.height)])
            ad = b // يُضاف إلى الشاشة بعد التحميل، فالصندوق المخفي بلا أبعاد
        }
        ad?.load(Request())
    }
    func show(_ on: Bool) { wanted = on; apply(); if on, started { load() } }
    private func apply() { box.isHidden = !(wanted && loaded) }
    func bannerViewDidReceiveAd(_ b: BannerView) {
        NSLog("MasalikAds loaded %@", NSCoder.string(for: b.adSize.size))
        if b.superview == nil { box.addArrangedSubview(b) }
        loaded = true
        apply()
    }
    func bannerView(_ b: BannerView, didFailToReceiveAdWithError e: Error) { NSLog("MasalikAds %@", e.localizedDescription) }

    var hasPrivacyOptions: Bool { ConsentInformation.shared.privacyOptionsRequirementStatus == .required }
    func privacyOptions() { if let vc { ConsentForm.presentPrivacyOptionsForm(from: vc) { _ in } } }
}
