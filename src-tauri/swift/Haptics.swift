// The trackpad's haptic tap, as macOS gives when a swipe in Mail passes the point where
// letting go deletes. Only Force Touch trackpads have one; elsewhere this does nothing.

import AppKit

@_cdecl("skola_haptic_tap")
public func skolaHapticTap() {
	DispatchQueue.main.async {
		NSHapticFeedbackManager.defaultPerformer.perform(.alignment, performanceTime: .now)
	}
}
