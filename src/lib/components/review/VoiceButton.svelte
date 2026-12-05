<script lang="ts">
	import { onDestroy } from 'svelte';
	import { addVoice } from '#lib/actions.ts';
	import { haptics } from '#lib/haptics.ts';
	import { m } from '#lib/paraglide/messages.js';
	import { nextNudge, voice, type Nudge } from '#lib/voice.svelte.ts';

	// Hold to speak the answer; letting go saves the recording and reveals the card. Nudges
	// come faster as the target length nears, then a double tap each second past it.
	type Props = { onrecorded: (id: string) => void };
	let { onrecorded }: Props = $props();

	// Shorter than this is a tap, not an answer: nothing is kept.
	const MIN_MS = 600;
	// Past this the recording ends by itself, as if let go; it keeps a file within what the
	// server takes.
	const MAX_MS = 5 * 60_000;
	// Speech stays clear at 16 kHz, where AAC comes to about 14 kbit/s; at the microphone's own
	// rate WebKit's AAC ignores the bit rate asked for and takes three times that.
	const SAMPLE_RATE = 16_000;
	const BITS_PER_SECOND = 16_000;
	// AAC in MP4 first: every browser plays it back. WebKit's own WebM has no duration, and
	// Safari then shows an error instead of playing. Firefox records only Opus.
	const TYPES = [
		'audio/mp4;codecs=mp4a.40.2',
		'audio/mp4',
		'audio/webm;codecs=opus',
		'audio/ogg;codecs=opus'
	];

	let phase = $state<'idle' | 'starting' | 'recording' | 'saving'>('idle');
	let elapsed = $state(0);
	let hint = $state('');
	let held = false;
	let stream: MediaStream | undefined;
	let context: AudioContext | undefined;
	let recorder: MediaRecorder | undefined;
	let timer: ReturnType<typeof setInterval> | undefined;

	function release() {
		clearInterval(timer);
		stream?.getTracks().forEach((track) => track.stop());
		stream = undefined;
		void context?.close().catch(() => {});
		context = undefined;
	}

	// The microphone resampled to 16 kHz, or as it is where a browser can't (Firefox refuses
	// to connect a stream to a context of another rate).
	function downsampled(input: MediaStream) {
		if (!context) return input;
		try {
			const destination = context.createMediaStreamDestination();
			context.createMediaStreamSource(input).connect(destination);
			return destination.stream;
		} catch {
			return input;
		}
	}

	async function start() {
		if (phase !== 'idle') return;
		held = true;
		hint = '';
		haptics.tick();
		phase = 'starting';
		// Made inside the press: iOS starts audio only from a gesture, not after an await.
		try {
			context = new AudioContext({ sampleRate: SAMPLE_RATE });
			void context.resume();
		} catch {
			context = undefined;
		}
		try {
			stream = await navigator.mediaDevices.getUserMedia({
				audio: {
					channelCount: 1,
					echoCancellation: true,
					noiseSuppression: true,
					autoGainControl: true
				}
			});
		} catch {
			release();
			phase = 'idle';
			hint = m.review_no_microphone();
			return;
		}
		// Let go while the microphone was still opening, or while asked for access.
		if (!held) {
			release();
			phase = 'idle';
			hint = m.review_hold_to_speak();
			return;
		}
		const mimeType = TYPES.find((type) => MediaRecorder.isTypeSupported(type));
		const chunks: Blob[] = [];
		const startedAt = Date.now();
		const own = new MediaRecorder(downsampled(stream), {
			mimeType,
			audioBitsPerSecond: BITS_PER_SECOND
		});
		recorder = own;
		own.ondataavailable = (event) => event.data.size && chunks.push(event.data);
		own.onstop = async () => {
			const long = Date.now() - startedAt >= MIN_MS;
			const keep = long && phase === 'saving';
			release();
			if (!keep) {
				phase = 'idle';
				if (!long) hint = m.review_hold_to_speak();
				return;
			}
			const id = await addVoice(new Blob(chunks, { type: own.mimeType || mimeType }));
			phase = 'idle';
			onrecorded(id);
		};
		own.start();
		phase = 'recording';
		elapsed = 0;
		const targetMs = voice.target * 1000;
		let nudge: Nudge = nextNudge(null, targetMs);
		timer = setInterval(() => {
			elapsed = Date.now() - startedAt;
			if (elapsed >= MAX_MS) return finish();
			if (elapsed < nudge.at) return;
			haptics.pulses(nudge.taps);
			nudge = nextNudge(nudge.at, targetMs);
		}, 100);
	}

	function finish() {
		held = false;
		if (phase !== 'recording') return;
		phase = 'saving';
		recorder?.stop();
	}

	function cancel() {
		held = false;
		if (phase !== 'recording') return;
		phase = 'idle';
		recorder?.stop();
	}

	onDestroy(() => {
		if (recorder?.state === 'recording') {
			phase = 'idle';
			recorder.stop();
		}
		release();
	});

	const seconds = $derived(Math.floor(elapsed / 1000));
	const target = $derived(
		`${Math.floor(voice.target / 60)}:${String(voice.target % 60).padStart(2, '0')}`
	);
	const clock = $derived(`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`);
	const isHoldKey = (event: KeyboardEvent) => event.key === ' ' || event.key === 'Enter';
</script>

<button
	type="button"
	class="voice"
	class:recording={phase === 'recording'}
	aria-label={m.review_hold_to_speak_answer()}
	oncontextmenu={(event) => event.preventDefault()}
	onpointerdown={(event) => {
		if (event.button !== 0) return;
		event.preventDefault();
		event.currentTarget.setPointerCapture(event.pointerId);
		void start();
	}}
	onpointerup={finish}
	onpointercancel={cancel}
	onkeydown={(event) => {
		if (!isHoldKey(event)) return;
		event.preventDefault();
		event.stopPropagation();
		if (!event.repeat) void start();
	}}
	onkeyup={(event) => {
		if (!isHoldKey(event)) return;
		event.preventDefault();
		finish();
	}}
	onblur={cancel}
>
	{#if phase === 'recording'}
		{m.review_release_to_reveal()} <span class="clock">{clock} / {target}</span>
	{:else if hint}
		{hint}
	{:else}
		{m.review_hold_to_speak()}
	{/if}
</button>

<style>
	.voice {
		user-select: none;
		-webkit-user-select: none;
		-webkit-touch-callout: none;
		touch-action: none;
	}

	.recording {
		animation: breathe 1.6s ease-in-out infinite;
	}

	.clock {
		font-size: var(--text-sm);
		font-variant-numeric: tabular-nums;
		opacity: 0.6;
	}

	@keyframes breathe {
		50% {
			opacity: 0.6;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.recording {
			animation: none;
		}
	}
</style>
