import CoreLocation
import UIKit

/// الموقع للخريطة، وتسجيل الرحلة والشاشة مقفلة. النقاط تُكتب في ملف تقرؤه الواجهة عند عودتها.
final class Location: NSObject, CLLocationManagerDelegate {
    private let m = CLLocationManager()
    private let file = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("track.csv")
    private var live = false, tracking = false
    private var last: CLLocation?
    var onFix: ((CLLocation) -> Void)?, onError: ((Int) -> Void)?

    override init() {
        super.init()
        try? FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        m.delegate = self
        m.desiredAccuracy = kCLLocationAccuracyBestForNavigation
        m.activityType = .otherNavigation
        m.pausesLocationUpdatesAutomatically = false
    }

    func setLive(_ on: Bool) { live = on; update(); if on, let l = last, -l.timestamp.timeIntervalSinceNow < 5 { onFix?(l) } }
    func startTrack(fresh: Bool) { if fresh { try? FileManager.default.removeItem(at: file) }; tracking = true; update() }
    func stopTrack() { tracking = false; update() }
    func drain() -> String {
        guard let s = try? String(contentsOf: file, encoding: .utf8) else { return "[]" }
        try? FileManager.default.removeItem(at: file)
        return "[" + s.split(separator: "\n").joined(separator: ",") + "]"
    }

    private func update() {
        guard live || tracking else { m.stopUpdatingLocation(); m.allowsBackgroundLocationUpdates = false; return }
        switch m.authorizationStatus {
        case .notDetermined: m.requestWhenInUseAuthorization()
        case .denied, .restricted: onError?(1)
        default:
            m.allowsBackgroundLocationUpdates = tracking // الخلفية أثناء التسجيل فقط
            m.showsBackgroundLocationIndicator = true
            m.startUpdatingLocation()
        }
    }
    func locationManagerDidChangeAuthorization(_ m: CLLocationManager) { if m.authorizationStatus != .notDetermined, live || tracking { update() } }
    func locationManager(_ m: CLLocationManager, didFailWithError e: Error) {
        if (e as? CLError)?.code == .denied { onError?(1) } else if (e as? CLError)?.code != .locationUnknown { onError?(2) }
    }
    func locationManager(_ m: CLLocationManager, didUpdateLocations ls: [CLLocation]) {
        for l in ls where l.horizontalAccuracy >= 0 {
            last = l
            if tracking { write(l) }
        }
        if live, let l = last, UIApplication.shared.applicationState != .background { onFix?(l) }
    }
    private func write(_ l: CLLocation) {
        let alt = l.verticalAccuracy > 0 ? String(Int(l.altitude.rounded())) : "null"
        let s = String(format: "[%.6f,%.6f,%@,%.2f,%.1f,%.0f]\n", locale: Locale(identifier: "en_US_POSIX"), l.coordinate.longitude, l.coordinate.latitude, alt, max(0, l.speed), l.horizontalAccuracy, l.timestamp.timeIntervalSince1970 * 1000)
        if let h = try? FileHandle(forWritingTo: file) { h.seekToEndOfFile(); h.write(Data(s.utf8)); try? h.close() }
        else { try? Data(s.utf8).write(to: file, options: .completeFileProtectionUntilFirstUserAuthentication) }
        #if DEBUG
        if UIApplication.shared.applicationState == .background { SelfTest.background += 1; SelfTest.save() }
        #endif
    }
}
