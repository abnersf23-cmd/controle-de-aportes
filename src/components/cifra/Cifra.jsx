// O personagem da Cifra (robozinho redondo com antena). `mood`: calma | pensando | alerta | feliz.
const MOODS = {
  calma: {
    body: '#10B981',
    ring: '#34D399',
    glow: '#10B98126',
    eyeL: 'M40 48 L40 56',
    eyeR: 'M60 48 L60 56',
    mouth: 'M44 63 Q50 67 56 63',
    label: 'Cifra tranquila'
  },
  pensando: {
    body: '#7C3AED',
    ring: '#A78BFA',
    glow: '#8B5CF62E',
    eyeL: 'M43 46 L43 51',
    eyeR: 'M62 46 L62 51',
    mouth: 'M45 64 L55 64',
    label: 'Cifra trabalhando'
  },
  alerta: {
    body: '#D97706',
    ring: '#FBBF24',
    glow: '#F59E0B2E',
    eyeL: 'M39 45 L39 57',
    eyeR: 'M61 45 L61 57',
    mouth: 'M47 64 a3 3 0 1 0 6 0 a3 3 0 1 0 -6 0',
    label: 'Cifra avisando'
  },
  feliz: {
    body: '#10B981',
    ring: '#FDE68A',
    glow: '#FDE68A2E',
    eyeL: 'M35 53 Q40 46 45 53',
    eyeR: 'M55 53 Q60 46 65 53',
    mouth: 'M40 61 Q50 71 60 61',
    label: 'Cifra comemorando'
  }
};

export default function Cifra({ size = 40, mood = 'calma', float = true, className = '' }) {
  const m = MOODS[mood] || MOODS.calma;
  return (
    <svg className={`${float ? 'cifra-float' : ''} shrink-0 ${className}`} width={size} height={size} viewBox="0 0 100 100" role="img" aria-label={m.label}>
      <circle cx="50" cy="52" r="45" fill={m.glow} />
      <line x1="50" y1="18" x2="50" y2="9" stroke={m.ring} strokeWidth="3" strokeLinecap="round" />
      <circle cx="50" cy="7" r="4.5" fill={m.ring} />
      <circle cx="50" cy="52" r="34" fill={m.body} />
      <rect x="25" y="37" width="50" height="34" rx="17" fill="#052E22" />
      <path d={m.eyeL} stroke="#A7F3D0" strokeWidth="5" strokeLinecap="round" fill="none" />
      <path d={m.eyeR} stroke="#A7F3D0" strokeWidth="5" strokeLinecap="round" fill="none" />
      <path d={m.mouth} stroke="#A7F3D0" strokeWidth="3" strokeLinecap="round" fill="none" />
      {mood === 'pensando' && (
        <g className="cifra-spin">
          <circle cx="50" cy="8" r="4" fill="#C4B5FD" />
        </g>
      )}
      {mood === 'feliz' && (
        <path d="M12 22 L12 30 M8 26 L16 26 M86 18 L86 26 M82 22 L90 22" stroke="#FDE68A" strokeWidth="3" strokeLinecap="round" fill="none" />
      )}
    </svg>
  );
}
