// Legacy synth loop; the room UI no longer plays it. The engine file itself is
// removed in MU0c per the Phase 5 plan.
// Schedule a short, original arrangement with the Web Audio clock.
// No music files, third-party streams or provider data are used.
export function playLoop(track: { bpm: number; root: number }) {
  const ctx = new AudioContext()
  const beat = 60 / track.bpm
  const bus = ctx.createGain()
  bus.gain.value = 0.45
  bus.connect(ctx.destination)
  const tone = (
    start: number,
    hz: number,
    length: number,
    volume: number,
    wave: OscillatorType,
    drop = false,
  ) => {
    const osc = ctx.createOscillator()
    const envelope = ctx.createGain()
    osc.type = wave
    osc.frequency.setValueAtTime(hz, start)
    if (drop) osc.frequency.exponentialRampToValueAtTime(46, start + 0.085)
    envelope.gain.setValueAtTime(0, start)
    envelope.gain.linearRampToValueAtTime(volume, start + 0.009)
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + length)
    osc.connect(envelope).connect(bus)
    osc.start(start)
    osc.stop(start + length + 0.01)
  }
  const pitch = (n: number) => 440 * 2 ** ((track.root + n - 69) / 12)
  let cursor = ctx.currentTime + 0.08,
    step = 0
  const schedule = () => {
    while (cursor < ctx.currentTime + 0.45) {
      const offset = [0, -5, 3, -2][Math.floor(step / 16) % 4]
      if (step % 4 === 0) tone(cursor, 160, 0.22, 0.6, 'sine', true)
      if (step % 4 === 2) tone(cursor, pitch(offset - 12), beat, 0.42, 'triangle')
      if (step % 8 === 0)
        for (const n of [0, offset === 0 ? 3 : 4, 7, 14])
          tone(cursor, pitch(offset + n + 12), beat * 3, 0.12, 'sine')
      const pattern = track.bpm > 120 ? [0, 7, 12, 15, 14, 7, 3, 12] : [12, 7, 3, 0, 7, 12, 14, 7]
      if (step % 2 === 1 && step % 16 !== 15)
        tone(
          cursor,
          pitch(offset + pattern[Math.floor(step / 2) % 8] + 12),
          beat * 0.85,
          0.14,
          'triangle',
        )
      step++
      cursor += beat / 4
    }
  }
  schedule()
  const timer = window.setInterval(schedule, 100)
  return () => {
    window.clearInterval(timer)
    void ctx.close()
  }
}
