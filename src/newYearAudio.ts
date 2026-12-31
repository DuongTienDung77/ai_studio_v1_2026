// Engine âm thanh cho màn Chào Xuân — tự tổng hợp bằng Web Audio API,
// không cần file nhạc ngoài (không lo bản quyền, không tốn băng thông).
// Bao gồm: nhạc nền ngũ cung lặp vô hạn, chuông khi từng con giáp
// hiện lên, tiếng trống/chuông lớn và pháo hoa ở màn kết.

type SoundState = 'blocked' | 'playing' | 'muted';

// Thang ngũ cung C (C5 D5 E5 G5 A5 C6 D6 E6) — giai điệu xuân.
const PENTA = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];

// Giai điệu 24 bước (null = nốt lặng), mỗi bước 300ms → vòng lặp ~7.2s.
const MELODY: Array<number | null> = [
  0, 2, 3, 4, 3, 2, 1, 2,
  0, 1, 2, 4, 3, null, 1, null,
  2, 3, 4, 5, 4, 3, 2, 3,
];

const STEP_MS = 300;
const MASTER_VOL = 0.85;

class NewYearAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private step = 0;
  private unlocked = false;
  private muted = false;
  private noiseBuf: AudioBuffer | null = null;

  isMuted(): boolean {
    return this.muted;
  }

  // Cố mở/kích hoạt AudioContext. Trả về true nếu âm thanh chạy thật sự.
  async unlock(): Promise<boolean> {
    try {
      if (!this.ctx) {
        const w = window as Window & { webkitAudioContext?: typeof AudioContext };
        const Ctor = window.AudioContext ?? w.webkitAudioContext;
        if (!Ctor) return false;
        this.ctx = new Ctor();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : MASTER_VOL;
        this.master.connect(this.ctx.destination);
      }
      if (this.ctx.state === 'suspended') {
        try {
          await this.ctx.resume();
        } catch {
          // Chưa có cử chỉ của người dùng — chờ lần chạm tiếp theo.
        }
      }
      if (this.ctx.state !== 'running') return false;
      this.unlocked = true;
      this.startMelody();
      return true;
    } catch {
      return false;
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.master) {
      this.master.gain.setTargetAtTime(muted ? 0 : MASTER_VOL, this.ctx.currentTime, 0.05);
    }
  }

  // Chuông nhỏ khi từng con giáp được chiếu sáng (step 0..11, cao dần).
  chime(step: number): void {
    if (!this.ready()) return;
    const freq = PENTA[step % PENTA.length];
    this.bell(freq, 0.16, 0.9);
    this.bell(freq * 2, 0.05, 0.5, 0.06);
  }

  // Trống + chuông lớn và pháo hoa khi vào màn kết.
  finale(): void {
    if (!this.ready()) return;
    this.gong();
    this.fireworks(7);
    [0, 2, 4, 5, 7].forEach((note, index) => {
      window.setTimeout(() => {
        this.bell(PENTA[Math.min(note, PENTA.length - 1)], 0.14, 1.2);
      }, 600 + index * 240);
    });
  }

  // Dừng hẳn mọi âm thanh (gọi khi component unmount).
  stop(): void {
    this.stopMelody();
    if (this.ctx) {
      void this.ctx.close().catch(() => undefined);
      this.ctx = null;
      this.master = null;
      this.unlocked = false;
    }
  }

  private ready(): boolean {
    return this.unlocked && this.ctx !== null && this.master !== null;
  }

  private startMelody(): void {
    if (this.timer !== null || !this.ctx) return;
    this.timer = setInterval(() => this.tick(), STEP_MS);
  }

  private stopMelody(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private tick(): void {
    if (!this.ctx || !this.master) return;
    const index = this.step % MELODY.length;
    const note = MELODY[index];
    if (index % 8 === 0) this.pluck(index === 0 ? 130.81 : 98.0, 0.05, 1.4);
    if (note !== null) {
      this.bell(PENTA[note], 0.09, 0.55);
      if (index % 4 === 2) this.bell(PENTA[note] * 2, 0.025, 0.35, 0.12);
    }
    this.step += 1;
  }

  // Chuông hai lớp: thân triangle + hơi bóng sine octave trên.
  private bell(freq: number, vol: number, dur: number, delay = 0): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(Math.max(vol, 0.0002), t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const harmonic = ctx.createOscillator();
    harmonic.type = 'sine';
    harmonic.frequency.value = freq * 2.01;
    const hGain = ctx.createGain();
    hGain.gain.setValueAtTime(0.0001, t);
    hGain.gain.exponentialRampToValueAtTime(Math.max(vol * 0.3, 0.0002), t + 0.01);
    hGain.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.6);
    osc.connect(gain);
    gain.connect(master);
    harmonic.connect(hGain);
    hGain.connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.1);
    harmonic.start(t);
    harmonic.stop(t + dur + 0.1);
  }

  // Nốt trầm trống nhạc (C3/G2) giữ nhịp cho giai điệu.
  private pluck(freq: number, vol: number, dur: number): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(Math.max(vol, 0.0002), t + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.1);
  }

  private noise(): AudioBuffer {
    const ctx = this.ctx;
    if (!this.noiseBuf && ctx) {
      const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 2), ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
    }
    return this.noiseBuf as AudioBuffer;
  }

  // Tiếng trống/chuông lớn: chồng nhiều bồi âm rung lâu + tiếng gõ noise.
  private gong(): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return;
    const t = ctx.currentTime;
    const partials = [98.0, 130.81, 164.81, 196.0, 261.63, 329.63];
    partials.forEach((freq, index) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq * (1 + (index % 2 === 0 ? 0.0025 : -0.0035) * (index + 1));
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.3 / (1 + index * 0.8), 0.0002), t + 0.03 + index * 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(4.5 - index * 0.45, 1));
      osc.connect(gain);
      gain.connect(master);
      osc.start(t);
      osc.stop(t + 5);
    });
    const strike = ctx.createBufferSource();
    strike.buffer = this.noise();
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 420;
    band.Q.value = 0.8;
    const strikeGain = ctx.createGain();
    strikeGain.gain.setValueAtTime(0.16, t);
    strikeGain.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
    strike.connect(band);
    band.connect(strikeGain);
    strikeGain.connect(master);
    strike.start(t);
    strike.stop(t + 1.4);
  }

  private fireworks(count: number): void {
    for (let k = 0; k < count; k += 1) {
      window.setTimeout(() => this.burst(), k === 0 ? 0 : 350 + Math.random() * 900 * k);
    }
  }

  // Một tiếng pháo hoa: dải noise qua bandpass cao, tắt nhanh.
  private burst(): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise();
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 900 + Math.random() * 2200;
    band.Q.value = 1.2;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.11, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.5 + Math.random() * 0.4);
    src.connect(band);
    band.connect(gain);
    gain.connect(master);
    src.start(t);
    src.stop(t + 1);
  }
}

let engine: NewYearAudio | null = null;

export function getNewYearAudio(): NewYearAudio {
  if (!engine) engine = new NewYearAudio();
  return engine;
}

export type { SoundState };
