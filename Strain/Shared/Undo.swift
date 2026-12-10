import Observation
import SwiftUI

/// "Deleted · Undo" bar: deletes happen at once and can be taken back for a few seconds,
/// instead of asking "Are you sure?" first.
@MainActor @Observable
final class UndoCenter {
    struct Offer: Identifiable { let id = UUID(); let message: String; let undo: () -> Void }
    private(set) var offer: Offer?

    func offer(_ message: String, undo: @escaping () -> Void) {
        let o = Offer(message: message, undo: undo)
        offer = o
        AccessibilityNotification.Announcement("\(message). Undo is available.").post()
        // VoiceOver users need longer to reach the button.
        let seconds: Double = UIAccessibility.isVoiceOverRunning ? 20 : 8
        Task { try? await Task.sleep(for: .seconds(seconds)); if offer?.id == o.id { offer = nil } }
    }

    func undoNow() { offer?.undo(); offer = nil }
    func dismiss() { offer = nil }
}

struct UndoBar: View {
    @Environment(UndoCenter.self) private var center

    var body: some View {
        if let o = center.offer {
            HStack(spacing: 12) {
                Text(o.message).font(.subheadline.weight(.semibold))
                Spacer()
                Button("Undo") { center.undoNow() }
                    .font(.subheadline.bold())
                    .buttonStyle(.borderedProminent)
                    .tint(Theme.load)
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 10)
            .background(.regularMaterial, in: .capsule)
            .padding(.horizontal)
            .padding(.bottom, 60)   // above the tab bar
            .transition(.move(edge: .bottom).combined(with: .opacity))
            .accessibilityElement(children: .contain)
        }
    }
}
