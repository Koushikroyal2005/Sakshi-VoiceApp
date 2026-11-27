import type { CaptureContext, TranscriptionProvider } from './ports'
import { VoiceFailure, assertActive, requestJson } from './reliability'
import { isRecord } from '../../shared/contracts'

interface RecognitionResult {
  isFinal: boolean
  0: { transcript: string }
}
interface RecognitionEvent {
  resultIndex: number
  results: ArrayLike<RecognitionResult>
}
interface Recognition {
  lang: string
  interimResults: boolean
  continuous: boolean
  maxAlternatives: number
  onstart: (() => void) | null
  onresult: ((event: RecognitionEvent) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}
export class BrowserTranscription implements TranscriptionProvider {
  readonly id = 'browser-web-speech'
  private recognition: Recognition | null = null
  stop() {
    try {
      this.recognition?.stop()
    } catch {}
  }
  async listen(ctx: CaptureContext): Promise<string> {
    assertActive(ctx.signal)
    const w = window as unknown as {
      SpeechRecognition?: new () => Recognition
      webkitSpeechRecognition?: new () => Recognition
    }
    const R = w.SpeechRecognition || w.webkitSpeechRecognition
    if (!R) throw new VoiceFailure('speech_unsupported')
    if (this.recognition) throw new VoiceFailure('already_listening')
    return new Promise((resolve, reject) => {
      const rec = new R()
      this.recognition = rec
      rec.lang = ctx.language
      rec.interimResults = true
      rec.continuous = false
      rec.maxAlternatives = 1
      let settled = false,
        text = '',
        timeout: ReturnType<typeof setTimeout> | undefined
      function done(error?: unknown) {
        if (settled) return
        settled = true
        clearTimeout(timeout)
        ctx.signal.removeEventListener('abort', cancel)
        rec.onstart = rec.onresult = rec.onerror = rec.onend = null
        if (error) {
          try {
            rec.abort()
          } catch {}
          reject(error)
        } else if (text.trim()) resolve(text.trim())
        else reject(new VoiceFailure('no_speech'))
      }
      const finish = (error?: unknown) => {
        if (settled) return
        if (this.recognition === rec) this.recognition = null
        done(error)
      }
      const cancel = () => finish(new DOMException('Cancelled', 'AbortError'))
      ctx.signal.addEventListener('abort', cancel, { once: true })
      rec.onstart = () => {
        if (!settled && !ctx.signal.aborted) ctx.onListening()
      }
      rec.onresult = (e) => {
        if (settled || ctx.signal.aborted) return
        let interim = '',
          final = ''
        for (let j = 0; j < e.results.length; j++) {
          const r = e.results[j]
          if (r.isFinal) final += r[0].transcript + ' '
          else interim += r[0].transcript + ' '
        }
        if (final.trim()) text = final
        ctx.onPartial((final + interim).trim())
        if (text.trim() && !interim.trim()) {
          try {
            rec.stop()
          } catch {}
        }
      }
      rec.onerror = (e) =>
        finish(
          e.error === 'no-speech'
            ? new VoiceFailure('no_speech')
            : e.error === 'not-allowed'
              ? new DOMException('Microphone denied', 'NotAllowedError')
              : new VoiceFailure('provider_unavailable'),
        )
      rec.onend = () => finish()
      timeout = setTimeout(() => finish(new VoiceFailure('no_speech')), 18000)
      try {
        rec.start()
      } catch (e) {
        finish(e)
      }
    })
  }
}

export class SarvamTranscription implements TranscriptionProvider {
  readonly id = 'sarvam-saaras-v4'
  private recorder: MediaRecorder | null = null
  private stopRecording: (() => void) | null = null
  stop() {
    this.stopRecording?.()
  }
  async listen(ctx: CaptureContext): Promise<string> {
    assertActive(ctx.signal)
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined')
      throw new VoiceFailure('speech_unsupported')
    // Permission prompts cannot be cancelled by JS. Controller retains its capture lock until this settles.
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    })
    try {
      assertActive(ctx.signal)
      const blob = await this.record(stream, ctx)
      assertActive(ctx.signal)
      ctx.onProcessing()
      const form = new FormData()
      const ext = blob.type.includes('mp4') ? 'mp4' : blob.type.includes('ogg') ? 'ogg' : 'webm'
      form.append('audio', blob, 'recording.' + ext)
      form.append('language', ctx.language)
      form.append('keyterms', JSON.stringify(ctx.keyterms.slice(0, 50)))
      const result = await requestJson('stt', ctx.signal, { method: 'POST', body: form })
      if (
        !isRecord(result) ||
        typeof result.transcript !== 'string' ||
        !result.transcript.trim() ||
        result.transcript.length > 500
      )
        throw new VoiceFailure('no_speech')
      return result.transcript.trim()
    } finally {
      this.recorder = null
      this.stopRecording = null
      stream.getTracks().forEach((t) => t.stop())
      ctx.onLevel(0)
    }
  }
  private record(stream: MediaStream, ctx: CaptureContext): Promise<Blob> {
    return new Promise((resolve, reject) => {
      const recorder = new MediaRecorder(stream)
      this.recorder = recorder
      const parts: Blob[] = []
      let done = false,
        timer: ReturnType<typeof setTimeout> | undefined,
        stopTimer: ReturnType<typeof setTimeout> | undefined,
        interval: ReturnType<typeof setInterval> | undefined,
        audioCtx: AudioContext | undefined
      const cleanup = () => {
        clearTimeout(timer)
        clearTimeout(stopTimer)
        clearInterval(interval)
        ctx.signal.removeEventListener('abort', cancel)
        recorder.ondataavailable = recorder.onstop = recorder.onerror = null
        void audioCtx?.close().catch(() => {})
        ctx.onLevel(0)
        stream.getTracks().forEach((t) => t.stop())
      }
      const finish = (err?: unknown) => {
        if (done) return
        done = true
        cleanup()
        if (err) reject(err)
        else {
          const blob = new Blob(parts, {
            type: recorder.mimeType || parts[0]?.type || 'audio/webm',
          })
          blob.size ? resolve(blob) : reject(new VoiceFailure('no_speech'))
        }
      }
      const cancel = () => {
        try {
          if (recorder.state === 'recording') recorder.stop()
        } catch {}
        finish(new DOMException('Cancelled', 'AbortError'))
      }
      ctx.signal.addEventListener('abort', cancel, { once: true })
      recorder.ondataavailable = (e) => {
        if (e.data.size) parts.push(e.data)
      }
      recorder.onstop = () => finish()
      recorder.onerror = () => finish(new VoiceFailure('provider_unavailable'))
      const stop = () => {
        if (recorder.state === 'recording') {
          stopTimer = setTimeout(() => finish(new VoiceFailure('provider_unavailable')), 2500)
          try {
            recorder.stop()
          } catch (e) {
            finish(e)
          }
        }
      }
      this.stopRecording = stop
      try {
        recorder.start(200)
        ctx.onListening()
        timer = setTimeout(stop, 12000)
        // Actual microphone energy, not synthetic waveforms. Conservative endpoint heuristic.
        try {
          audioCtx = new AudioContext()
          void audioCtx.resume().catch(() => {})
          const analyser = audioCtx.createAnalyser()
          analyser.fftSize = 1024
          audioCtx.createMediaStreamSource(stream).connect(analyser)
          const data = new Float32Array(analyser.fftSize)
          let onset = 0,
            lastVoice = 0
          const start = performance.now()
          interval = setInterval(() => {
            analyser.getFloatTimeDomainData(data)
            const rms = Math.sqrt(data.reduce((n, x) => n + x * x, 0) / data.length)
            ctx.onLevel(Math.min(1, rms * 7))
            const now = performance.now()
            if (rms > 0.035) {
              if (!onset) onset = now
              lastVoice = now
            }
            if (onset && now - lastVoice > 1600 && now - start > 1800) stop()
          }, 100)
        } catch {
          /* Manual stop and max duration still work. */
        }
      } catch (e) {
        finish(e)
      }
    })
  }
}
