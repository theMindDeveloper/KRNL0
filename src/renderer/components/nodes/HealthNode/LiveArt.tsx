/**
 * Pictures for the live heart rate setup (health-biometrics F63): the three
 * phone screens of the Google Health app on the way to Share heart rate (the
 * thing to tap ringed in lime), and the watch talking to the laptop. Drawn in
 * SVG so they scale to any window size, light like a phone screen.
 */

const G = { ink: '#202124', ink2: '#5f6368', line: '#dadce0', fill: '#f1f3f4', blue: '#1a73e8', page: '#ffffff', lime: '#c9f158', limeInk: '#6e9a12', coral: '#ff7a59', dark: '#1d1f22' };
const F = { fontFamily: 'Geist, system-ui, sans-serif' };

/** The lime ring on the thing to tap. */
function Ring({ x, y, w, h }: { x: number; y: number; w: number; h: number }): JSX.Element {
  return (
    <g>
      <rect x={x - 3} y={y - 3} width={w + 6} height={h + 6} rx="7" fill="none" stroke={G.lime} strokeWidth="4.5" opacity="0.6" />
      <rect x={x - 2} y={y - 2} width={w + 4} height={h + 4} rx="6" fill="none" stroke={G.limeInk} strokeWidth="1.4" />
    </g>
  );
}

function Phone({ x, title, back = true, children }: { x: number; title: string; back?: boolean; children: JSX.Element }): JSX.Element {
  return (
    <g transform={`translate(${x} 4)`}>
      <rect x="0" y="0" width="100" height="192" rx="14" fill={G.dark} />
      <rect x="4" y="4" width="92" height="184" rx="11" fill={G.page} />
      <rect x="38" y="8" width="24" height="5" rx="2.5" fill={G.dark} />
      <text x="10" y="24" fontSize="6" fill={G.ink2}>9:41</text>
      {back && <path d="M12 36 l-4 4 l4 4" fill="none" stroke={G.ink2} strokeWidth="1.4" strokeLinecap="round" />}
      <text x={back ? 20 : 10} y="43" fontSize="9" fontWeight="600" fill={G.ink}>{title}</text>
      {children}
    </g>
  );
}

const Row = ({ y, label, sub, dot }: { y: number; label: string; sub?: string; dot?: string }): JSX.Element => (
  <g>
    <rect x="10" y={y} width="80" height={sub ? 24 : 18} rx="5" fill={G.fill} />
    {dot && <circle cx="19" cy={y + (sub ? 12 : 9)} r="4" fill={dot} />}
    <text x={dot ? 27 : 15} y={y + (sub ? 10.5 : 12)} fontSize="7" fontWeight="600" fill={G.ink}>{label}</text>
    {sub && <text x={dot ? 27 : 15} y={y + 19} fontSize="5.8" fill={G.ink2}>{sub}</text>}
    <path d={`M83 ${y + (sub ? 9 : 6)} l3 3 l-3 3`} fill="none" stroke={G.ink2} strokeWidth="1" />
  </g>
);

const Toggle = ({ x, y, on }: { x: number; y: number; on: boolean }): JSX.Element => (
  <g>
    <rect x={x} y={y} width="16" height="9" rx="4.5" fill={on ? G.blue : G.line} />
    <circle cx={on ? x + 11.5 : x + 4.5} cy={y + 4.5} r="3.4" fill={G.page} />
  </g>
);

/** Step 1: Google Health → Connections → Fitbit Air → Share heart rate, with Always visible on. */
export function ShareArt(): JSX.Element {
  return (
    <svg className="hw-setup-art" viewBox="0 0 360 200" role="img" aria-label="In the Google Health app: Connections, then Fitbit Air, then Share heart rate, with Always visible on" preserveAspectRatio="xMidYMid meet" style={F}>
      <rect x="0" y="0" width="360" height="200" rx="12" fill={G.fill} />
      <Phone x={14} title="Connections" back={false}>
        <g>
          <text x="10" y="58" fontSize="6" fill={G.ink2}>Your devices</text>
          <Row y={63} label="Fitbit Air" sub="Connected" dot={G.dark} />
          <Ring x={10} y={63} w={80} h={24} />
          <text x="10" y="104" fontSize="6" fill={G.ink2}>Apps and services</text>
          <Row y={109} label="Health Connect" />
          <Row y={131} label="Strava" />
          {/* the tab bar, Connections chosen */}
          <line x1="4" y1="166" x2="96" y2="166" stroke={G.line} />
          {[22, 42, 62, 80].map((cx, i) => <circle key={cx} cx={cx} cy="176" r="3.2" fill={i === 3 ? G.blue : G.line} />)}
        </g>
      </Phone>
      <path d="M121 100 l7 0 m-3 -3 l3 3 l-3 3" fill="none" stroke={G.ink2} strokeWidth="1.4" strokeLinecap="round" />
      <Phone x={130} title="Fitbit Air">
        <g>
          <rect x="34" y="52" width="32" height="22" rx="6" fill={G.dark} />
          <rect x="44" y="61" width="12" height="3" rx="1.5" fill={G.lime} />
          <text x="50" y="84" fontSize="5.8" textAnchor="middle" fill={G.ink2}>Battery 82%</text>
          <Row y={92} label="Notifications" />
          <Row y={114} label="Share heart rate" />
          <Ring x={10} y={114} w={80} h={18} />
          <Row y={136} label="Settings" />
        </g>
      </Phone>
      <path d="M237 100 l7 0 m-3 -3 l3 3 l-3 3" fill="none" stroke={G.ink2} strokeWidth="1.4" strokeLinecap="round" />
      <Phone x={246} title="Share heart rate">
        <g>
          <circle cx="50" cy="70" r="13" fill="#fde7e1" />
          <path d="M50 77 c-7 -5 -9 -8 -9 -11 a4 4 0 0 1 9 -2 a4 4 0 0 1 9 2 c0 3 -2 6 -9 11z" fill={G.coral} />
          <text x="50" y="96" fontSize="6.2" textAnchor="middle" fill={G.ink}>Sharing heart rate</text>
          <rect x="10" y="106" width="80" height="20" rx="5" fill={G.fill} />
          <text x="15" y="118.5" fontSize="7" fontWeight="600" fill={G.ink}>Always visible</text>
          <Toggle x={70} y={111.5} on />
          <Ring x={10} y={106} w={80} h={20} />
          <text x="10" y="140" fontSize="5.6" fill={G.ink2}>Apps and equipment</text>
          <text x="10" y="148" fontSize="5.6" fill={G.ink2}>can find your band at</text>
          <text x="10" y="156" fontSize="5.6" fill={G.ink2}>any time.</text>
        </g>
      </Phone>
    </svg>
  );
}

/** Step 2: the watch sends its heart rate to this laptop over Bluetooth. */
export function LinkArt(): JSX.Element {
  return (
    <svg className="hw-setup-art hw-lhr-linkart" viewBox="0 0 360 200" role="img" aria-label="The watch sends your heart rate to this laptop over Bluetooth" preserveAspectRatio="xMidYMid meet" style={F}>
      <rect x="0" y="0" width="360" height="200" rx="12" fill={G.fill} />
      {/* the laptop */}
      <rect x="44" y="52" width="128" height="84" rx="6" fill={G.dark} />
      <rect x="50" y="58" width="116" height="72" rx="3" fill={G.page} />
      <path d="M30 138 h156 l-8 10 h-140 z" fill="#c4c7cc" />
      <text x="60" y="74" fontSize="7" fontWeight="600" fill={G.ink}>Health · Now</text>
      <path d="M60 112 l10 -4 l10 2 l10 -8 l10 4 l10 -10 l10 6 l10 -3 l10 1" fill="none" stroke={G.coral} strokeWidth="1.8" strokeLinejoin="round" />
      <text x="146" y="90" fontSize="10" fontWeight="700" textAnchor="end" fill={G.ink}>72</text>
      <text x="158" y="90" fontSize="6" textAnchor="end" fill={G.ink2}>bpm</text>
      {/* the signal */}
      {[0, 1, 2].map((i) => <path key={i} d={`M${206 + i * 14} ${84 - i * 6} a ${18 + i * 10} ${18 + i * 10} 0 0 1 0 ${32 + i * 12}`} fill="none" stroke={G.blue} strokeWidth="2" strokeLinecap="round" opacity={1 - i * 0.25} transform={`rotate(180 ${206 + i * 14} ${100})`} />)}
      {/* the watch on its band */}
      <rect x="268" y="40" width="40" height="120" rx="18" fill="#2a2c30" />
      <rect x="262" y="78" width="52" height="44" rx="12" fill={G.dark} stroke="#3a3d42" />
      <rect x="282" y="98" width="12" height="3" rx="1.5" fill={G.lime} />
    </svg>
  );
}
