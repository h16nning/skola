// What the page can't tell from wheel events: when the fingers leave the trackpad. AppKit
// marks each scroll event with the gesture's phase, so while a row is being swiped this
// reports the lift-off at once, and drops the glide macOS adds after it, so the row stays
// where the fingers left it and the swipe ends when they do, as in Mail.

import AppKit

private var monitor: Any?
private var swiping = false
private var dropGlide = false

@_cdecl("skola_trackpad_watch")
public func skolaTrackpadWatch(_ lifted: @escaping @convention(c) () -> Void) {
	DispatchQueue.main.async {
		guard monitor == nil else { return }
		monitor = NSEvent.addLocalMonitorForEvents(matching: .scrollWheel) { event in
			// The glide's events carry a momentum phase and no phase of their own.
			if !event.momentumPhase.isEmpty { return dropGlide ? nil : event }
			if event.phase.contains(.began) || event.phase.contains(.mayBegin) { dropGlide = false }
			if swiping && (event.phase.contains(.ended) || event.phase.contains(.cancelled)) {
				swiping = false
				dropGlide = true
				lifted()
			}
			return event
		}
	}
}

// The page says when a gesture turns out to be a row swipe, and when it is over.
@_cdecl("skola_trackpad_swiping")
public func skolaTrackpadSwiping(_ on: Bool) {
	DispatchQueue.main.async { swiping = on }
}
