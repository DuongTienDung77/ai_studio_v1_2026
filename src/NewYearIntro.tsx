import { useEffect, useMemo, useRef, useState } from 'react';
import { Volume1, Volume2, VolumeX } from 'lucide-react';
import { getNewYearAudio } from './newYearAudio';
import type { SoundState } from './newYearAudio';

type Zodiac = { emoji: string; name: string; han: string };
type Particle = { left: number; delay: number; duration: number; size: number; hue: number };

// 12 con giáp — trình diễn lần lượt, kết thúc bằng Mùi (năm Đinh Mùi 2027).
const ZODIACS: Zodiac[] = [
  { emoji: '🐀', name: 'Tý', han: '子' },
  { emoji: '🐂', name: 'Sửu', han: '丑' },
  { emoji: '🐅', name: 'Dần', han: '寅' },
  { emoji: '🐇', name: 'Mão', han: '卯' },
  { emoji: '🐉', name: 'Thìn', han: '辰' },
  { emoji: '🐍', name: 'Tỵ', han: '巳' },
  { emoji: '🐎', name: 'Ngọ', han: '午' },
  { emoji: '🐐', name: 'Mùi', han: '未' },
  { emoji: '🐒', name: 'Thân', han: '申' },
  { emoji: '🐓', name: 'Dậu', han: '酉' },
  { emoji: '🐕', name: 'Tuất', han: '戌' },
  { emoji: '🐖', name: 'Hợi', han: '亥' },
];

const STAGE_MS = 950;
const FINALE_STAGE = 13;

// Hạt lửa vàng/đỏ bay lên — sinh giả ngẫu nhiên cố định để bố cục ổn định.
function seededParticles(count: number): Particle[] {
  const result: Particle[] = [];
  let seed = 7;
  const next = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
  for (let i = 0; i < count; i += 1) {
    result.push({
      left: Math.round(next() * 100),
      delay: Number((next() * 6).toFixed(2)),
      duration: Number((7 + next() * 5).toFixed(2)),
      size: Math.round(3 + next() * 4),
      hue: next() > 0.5 ? 45 : 8,
    });
  }
  return result;
}

const CSS = `
.ny-root{position:fixed;inset:0;z-index:9999;display:flex;flex-direction:column;align-items:center;justify-content:center;overflow:hidden;padding:24px;text-align:center;color:#f8ecd0;font-family:system-ui,-apple-system,'Segoe UI',Roboto,'Helvetica Neue',sans-serif;background:#0b0e16;user-select:none}
.ny-sky{position:absolute;inset:0;background:
 radial-gradient(900px 480px at 50% -10%, rgba(255,64,54,.30), transparent 65%),
 radial-gradient(700px 420px at 10% 110%, rgba(255,176,32,.16), transparent 60%),
 radial-gradient(700px 420px at 90% 108%, rgba(255,64,54,.20), transparent 60%),
 radial-gradient(1200px 700px at 50% 50%, rgba(24,33,56,.6), #0b0e16 78%)}
.ny-embers{position:absolute;inset:0;pointer-events:none}
.ny-embers span{position:absolute;bottom:-12px;border-radius:50%;opacity:0;animation:ny-rise linear infinite;box-shadow:0 0 10px 2px currentColor}
@keyframes ny-rise{0%{transform:translate3d(0,0,0);opacity:0}10%{opacity:.9}60%{opacity:.5}100%{transform:translate3d(26px,-106vh,0);opacity:0}}
.ny-lanterns{position:absolute;top:0;left:0;right:0;display:flex;justify-content:space-around;pointer-events:none}
.ny-lanterns span{font-size:40px;transform-origin:top center;animation:ny-swing ease-in-out infinite;filter:drop-shadow(0 10px 24px rgba(255,80,40,.45))}
.ny-lanterns span:nth-child(1){animation-duration:3.4s}
.ny-lanterns span:nth-child(2){animation-duration:4.1s;animation-delay:.6s;font-size:32px}
.ny-lanterns span:nth-child(3){animation-duration:3.8s;animation-delay:1.1s}
@keyframes ny-swing{0%,100%{transform:rotate(-6deg)}50%{transform:rotate(6deg)}}
.ny-skip{position:absolute;top:16px;right:16px;z-index:3;appearance:none;cursor:pointer;padding:9px 18px;border-radius:999px;border:1px solid rgba(255,255,255,.22);background:rgba(255,255,255,.08);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);color:#f8ecd0;font-size:13px;font-weight:600;letter-spacing:.04em;transition:background .2s,transform .2s}
.ny-skip:hover{background:rgba(255,255,255,.16);transform:translateY(-1px)}
.ny-sound{position:absolute;top:16px;left:16px;z-index:3;display:inline-flex;align-items:center;gap:8px;appearance:none;cursor:pointer;padding:9px 16px;border-radius:999px;border:1px solid rgba(255,255,255,.22);background:rgba(255,255,255,.08);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);color:#f8ecd0;font-size:13px;font-weight:600;letter-spacing:.04em;transition:background .2s,transform .2s}
.ny-sound:hover{background:rgba(255,255,255,.16);transform:translateY(-1px)}
.ny-sound:active{transform:scale(.97)}
.ny-sound svg{width:15px;height:15px;flex:none}
.ny-sound.is-hint{border-color:rgba(255,214,106,.55);animation:ny-sound-pulse 1.6s ease-in-out infinite}
@keyframes ny-sound-pulse{0%,100%{box-shadow:0 0 10px rgba(255,196,64,.18)}50%{box-shadow:0 0 22px rgba(255,196,64,.5)}}
.ny-content{position:relative;z-index:2;display:flex;flex-direction:column;align-items:center;gap:16px;max-width:960px;width:100%}
.ny-kicker{margin:0;font-size:11px;font-weight:700;letter-spacing:.35em;text-transform:uppercase;color:rgba(248,236,208,.6)}
.ny-title{margin:0;font-size:clamp(34px,7vw,62px);line-height:1.08;font-weight:800;text-shadow:0 0 34px rgba(255,150,40,.35)}
.ny-title-gold{background:linear-gradient(180deg,#fff1b8,#f9c04a 55%,#e8892a);-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 6px 22px rgba(255,170,40,.45))}
.ny-spotlight{display:flex;flex-direction:column;align-items:center;gap:4px;animation:ny-pop .7s cubic-bezier(.2,1.4,.4,1) both}
.ny-spot-emoji{font-size:clamp(84px,18vw,150px);line-height:1;filter:drop-shadow(0 14px 42px rgba(255,170,40,.4))}
.ny-spot-han{font-size:28px;letter-spacing:.25em;color:#ffd98a;opacity:.9}
.ny-spot-name{font-size:14px;font-weight:700;letter-spacing:.32em;text-transform:uppercase;color:rgba(248,236,208,.8)}
@keyframes ny-pop{0%{transform:scale(.5) rotate(-6deg);opacity:0}60%{transform:scale(1.08) rotate(2deg);opacity:1}100%{transform:scale(1) rotate(0);opacity:1}}
.ny-row{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;max-width:880px;margin-top:4px}
.ny-chip{display:flex;align-items:center;gap:7px;padding:6px 13px;border-radius:999px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.06);font-size:14px;opacity:.42;transform:scale(.94);transition:all .45s ease}
.ny-chip .ny-chip-emoji{font-size:17px;line-height:1}
.ny-chip.lit{opacity:1;transform:none;background:rgba(255,190,80,.15);border-color:rgba(255,200,90,.5);box-shadow:0 0 18px rgba(255,180,60,.28)}
.ny-chip.goat.lit{border-color:#ffd76a;box-shadow:0 0 28px rgba(255,196,64,.55)}
.ny-finale{display:flex;flex-direction:column;align-items:center;gap:14px;animation:ny-fadeup .8s ease both}
@keyframes ny-fadeup{from{opacity:0;transform:translateY(26px)}to{opacity:1;transform:none}}
.ny-lantern-big{font-size:62px;animation:ny-swing 3.2s ease-in-out infinite;transform-origin:top center;filter:drop-shadow(0 12px 30px rgba(255,80,40,.5))}
.ny-finish-title{margin:0;font-size:clamp(30px,6vw,52px);font-weight:800;color:#fff3d6;text-shadow:0 0 34px rgba(255,170,50,.5)}
.ny-finish-sub{margin:0;font-size:clamp(14px,2.4vw,18px);letter-spacing:.12em;color:rgba(248,236,208,.85)}
.ny-card{display:flex;align-items:center;gap:16px;margin-top:6px;padding:18px 26px;border-radius:26px;border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.08);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);box-shadow:0 18px 50px rgba(0,0,0,.45)}
.ny-logo{width:56px;height:56px;border-radius:15px;object-fit:cover;background:#fff;box-shadow:0 4px 14px rgba(0,0,0,.35)}
.ny-card-copy{display:flex;flex-direction:column;align-items:flex-start;gap:3px;text-align:left}
.ny-card-copy strong{font-size:18px;letter-spacing:.12em;color:#fff3d6}
.ny-card-copy span{font-size:13px;color:rgba(248,236,208,.75)}
.ny-domain{font-weight:800 !important;color:#ffd76a !important;letter-spacing:.08em !important;font-size:14px !important}
.ny-enter{margin-top:8px;appearance:none;border:0;cursor:pointer;padding:17px 52px;border-radius:999px;font-size:18px;font-weight:800;letter-spacing:.06em;color:#3a1c04;background:linear-gradient(180deg,#fff0ac,#ffc14d 55%,#efa02b);box-shadow:0 14px 40px rgba(255,170,40,.4),inset 0 2px 0 rgba(255,255,255,.65);animation:ny-pulse 2.2s ease-in-out infinite;transition:transform .2s}
.ny-enter:hover{transform:translateY(-2px) scale(1.02)}
.ny-enter:active{transform:scale(.98)}
@keyframes ny-pulse{0%,100%{box-shadow:0 14px 40px rgba(255,170,40,.35),inset 0 2px 0 rgba(255,255,255,.65)}50%{box-shadow:0 16px 58px rgba(255,190,60,.62),inset 0 2px 0 rgba(255,255,255,.65)}}
.ny-hint{margin:0;font-size:12px;color:rgba(248,236,208,.55)}
@media (max-width:560px){
 .ny-chip{padding:5px 9px}
 .ny-chip .ny-chip-name{display:none}
 .ny-sound{padding:9px 11px}
 .ny-sound .ny-sound-label{display:none}
 .ny-card{flex-direction:column;padding:16px 20px;gap:10px}
 .ny-card-copy{align-items:center;text-align:center}
}
@media (prefers-reduced-motion: reduce){
 .ny-root *{animation:none !important;transition:none !important}
}
`;

export default function NewYearIntro({ onEnter }: { onEnter: () => void }) {
  const [stage, setStage] = useState(0);
  const [sound, setSound] = useState<SoundState>('blocked');
  const particles = useMemo(() => seededParticles(18), []);
  const finaleSounded = useRef(false);
  const audio = getNewYearAudio();

  // Stage 0: mở màn đèn lồng → 1..12: lần lượt 12 con giáp → 13: lời chúc + nút Vào web.
  useEffect(() => {
    if (stage >= FINALE_STAGE) return;
    const timer = window.setTimeout(() => setStage(stage + 1), stage === 0 ? 1600 : STAGE_MS);
    return () => window.clearTimeout(timer);
  }, [stage]);

  // Tiếng chuông dâng cao dần theo từng con giáp; trống + pháo hoa ở màn kết.
  useEffect(() => {
    if (stage >= 1 && stage <= 12) audio.chime(stage - 1);
    if (stage >= FINALE_STAGE && !finaleSounded.current) {
      finaleSounded.current = true;
      audio.finale();
    }
  }, [stage, audio]);

  // Trình duyệt chặn tự phát âm thanh: thử mở luôn, nếu chưa được thì
  // mở ở lần chạm/phím đầu tiên của người dùng.
  useEffect(() => {
    let alive = true;
    const apply = (ok: boolean) => {
      if (alive && ok) setSound(audio.isMuted() ? 'muted' : 'playing');
    };
    void audio.unlock().then(apply);
    const onGesture = () => {
      void audio.unlock().then((ok) => {
        if (!ok || !alive) return;
        window.removeEventListener('pointerdown', onGesture);
        window.removeEventListener('keydown', onGesture);
        window.removeEventListener('touchstart', onGesture);
        apply(true);
      });
    };
    window.addEventListener('pointerdown', onGesture);
    window.addEventListener('keydown', onGesture);
    window.addEventListener('touchstart', onGesture);
    return () => {
      alive = false;
      window.removeEventListener('pointerdown', onGesture);
      window.removeEventListener('keydown', onGesture);
      window.removeEventListener('touchstart', onGesture);
      audio.stop();
    };
  }, [audio]);

  const toggleSound = () => {
    if (sound === 'playing') {
      audio.setMuted(true);
      setSound('muted');
      return;
    }
    if (sound === 'muted') audio.setMuted(false);
    void audio.unlock().then((ok) => setSound(ok ? 'playing' : 'blocked'));
  };

  const spotlight = stage >= 1 && stage <= 12 ? ZODIACS[stage - 1] : null;
  const finale = stage >= FINALE_STAGE;

  return (
    <div className="ny-root" role="dialog" aria-label="Chào xuân 2027 — Hàn Phong AI Studio">
      <style>{CSS}</style>
      <div className="ny-sky" aria-hidden="true" />
      <div className="ny-embers" aria-hidden="true">
        {particles.map((particle, index) => (
          <span
            key={index}
            style={{
              left: `${particle.left}%`,
              width: particle.size,
              height: particle.size,
              color: `hsl(${particle.hue} 92% 62%)`,
              background: `hsl(${particle.hue} 92% 62%)`,
              animationDelay: `${particle.delay}s`,
              animationDuration: `${particle.duration}s`,
            }}
          />
        ))}
      </div>
      <div className="ny-lanterns" aria-hidden="true">
        <span>🏮</span>
        <span>🏮</span>
        <span>🏮</span>
      </div>

      <button
        type="button"
        className={`ny-sound ${sound === 'blocked' ? 'is-hint' : ''}`}
        onClick={toggleSound}
        aria-label={sound === 'playing' ? 'Tắt âm thanh' : 'Bật âm thanh'}
      >
        {sound === 'playing' ? <Volume2 /> : sound === 'muted' ? <VolumeX /> : <Volume1 />}
        <span className="ny-sound-label">{sound === 'playing' ? 'Tắt âm thanh' : 'Bật âm thanh'}</span>
      </button>

      {!finale && (
        <button type="button" className="ny-skip" onClick={() => setStage(FINALE_STAGE)}>
          Bỏ qua →
        </button>
      )}

      <div className="ny-content">
        {!finale && (
          <>
            <p className="ny-kicker">Hàn Phong AI Studio · studio.hpai.online</p>
            <h1 className="ny-title">
              Chào <span className="ny-title-gold">Xuân 2027</span>
            </h1>
            {spotlight && (
              <div className="ny-spotlight" key={spotlight.name}>
                <span className="ny-spot-emoji">{spotlight.emoji}</span>
                <span className="ny-spot-han">{spotlight.han}</span>
                <span className="ny-spot-name">Năm con {spotlight.name}</span>
              </div>
            )}
            <div className="ny-row">
              {ZODIACS.map((zodiac, index) => (
                <span
                  key={zodiac.name}
                  className={`ny-chip ${stage >= index + 1 ? 'lit' : ''} ${zodiac.name === 'Mùi' ? 'goat' : ''}`}
                >
                  <span className="ny-chip-emoji">{zodiac.emoji}</span>
                  <span className="ny-chip-name">{zodiac.name}</span>
                </span>
              ))}
            </div>
          </>
        )}
        {finale && (
          <div className="ny-finale">
            <span className="ny-lantern-big" aria-hidden="true">🏮</span>
            <h2 className="ny-finish-title">Chúc Mừng Năm Mới 2027</h2>
            <p className="ny-finish-sub">Xuân Đinh Mùi · An khang · Thịnh vượng</p>
            <div className="ny-card">
              <img className="ny-logo" src="./assets/han-phong-ai-logo.png" alt="Logo Hàn Phong AI" />
              <div className="ny-card-copy">
                <strong>HÀN PHONG AI STUDIO</strong>
                <span>Fashion Studio · Ai studio · HP Photo</span>
                <span className="ny-domain">studio.hpai.online</span>
              </div>
            </div>
            <button type="button" className="ny-enter" onClick={onEnter}>
              VÀO WEB →
            </button>
            <p className="ny-hint">Bấm “Vào web” để bắt đầu trải nghiệm</p>
          </div>
        )}
      </div>
    </div>
  );
}
