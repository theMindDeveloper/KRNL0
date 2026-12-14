/**
 * Pictures of the Google Cloud console screens in the guided setup
 * (health-biometrics F46): each is a faithful, simplified drawing of the panel
 * you will see, with the one field or button to use ringed in lime and a pointer
 * on it. Drawn in SVG so they scale to any window size; light like the console.
 */

import { PERSONAL_PROJECT, type SetupStepId } from '../../../../shared/health/setupSteps';

const G = { ink: '#202124', ink2: '#5f6368', line: '#dadce0', fill: '#f1f3f4', blue: '#1a73e8', page: '#ffffff', lime: '#c9f158', limeInk: '#6e9a12' };
const F = { fontFamily: 'Geist, system-ui, sans-serif' };

function Frame({ title, url, children }: { title: string; url: string; children: JSX.Element }): JSX.Element {
  return (
    <g style={F}>
      <rect x="1" y="1" width="358" height="198" rx="10" fill={G.page} stroke={G.line} />
      {/* the browser's address bar */}
      <rect x="1" y="1" width="358" height="20" rx="10" fill={G.fill} />
      <rect x="1" y="12" width="358" height="9" fill={G.fill} />
      {[10, 19, 28].map((x) => <circle key={x} cx={x} cy="11" r="2.6" fill={G.line} />)}
      <rect x="42" y="5" width="276" height="12" rx="6" fill={G.page} />
      <text x="50" y="14" fontSize="7.5" fill={G.ink2}>{url}</text>
      {/* the console's top bar */}
      <line x1="1" y1="38" x2="359" y2="38" stroke={G.line} />
      <text x="12" y="33" fontSize="9" fill={G.ink2}>≡</text>
      <text x="26" y="33" fontSize="9" fontWeight="600" fill={G.ink2}>Google Cloud</text>
      <rect x="104" y="24" width="96" height="12" rx="6" fill={G.fill} />
      <text x="112" y="33" fontSize="7.5" fill={G.ink2}>{PERSONAL_PROJECT} ▾</text>
      <text x="12" y="56" fontSize="11" fontWeight="600" fill={G.ink}>{title}</text>
      {children}
    </g>
  );
}

/** The lime ring and the pointer on the thing to use. */
function Mark({ x, y, w, h }: { x: number; y: number; w: number; h: number }): JSX.Element {
  return (
    <g>
      <rect x={x - 4} y={y - 4} width={w + 8} height={h + 8} rx="7" fill="none" stroke={G.lime} strokeWidth="5" opacity="0.55" />
      <rect x={x - 3} y={y - 3} width={w + 6} height={h + 6} rx="6" fill="none" stroke={G.limeInk} strokeWidth="1.6" />
      <path d={`M${x + w - 6} ${y + h - 2} l0 15 l4 -4 l3.5 7 l3 -1.5 l-3.5 -6.5 l5.5 0 z`} fill={G.ink} stroke={G.page} strokeWidth="1" />
    </g>
  );
}
const Field = ({ x, y, w, label, value }: { x: number; y: number; w: number; label: string; value: string }): JSX.Element => (
  <g>
    <rect x={x} y={y} width={w} height="22" rx="4" fill={G.page} stroke={G.line} />
    <text x={x + 8} y={y - 4} fontSize="7" fill={G.ink2}>{label}</text>
    <text x={x + 8} y={y + 14.5} fontSize="9" fill={G.ink}>{value}</text>
  </g>
);
const Btn = ({ x, y, w, label, primary = true }: { x: number; y: number; w: number; label: string; primary?: boolean }): JSX.Element => (
  <g>
    <rect x={x} y={y} width={w} height="20" rx="4" fill={primary ? G.blue : G.page} stroke={primary ? G.blue : G.line} />
    <text x={x + w / 2} y={y + 13.5} fontSize="8" fontWeight="600" textAnchor="middle" fill={primary ? G.page : G.blue}>{label}</text>
  </g>
);
const Lines = ({ x, y, ws }: { x: number; y: number; ws: number[] }): JSX.Element => <g>{ws.map((w, i) => <rect key={i} x={x} y={y + i * 9} width={w} height="4" rx="2" fill={G.fill} />)}</g>;
const Check = ({ x, y, on = true }: { x: number; y: number; on?: boolean }): JSX.Element => (
  <g><rect x={x} y={y} width="10" height="10" rx="2" fill={on ? G.blue : G.page} stroke={on ? G.blue : G.line} />{on && <path d={`M${x + 2.2} ${y + 5.2} l2.4 2.4 l3.6 -4.6`} fill="none" stroke={G.page} strokeWidth="1.6" />}</g>
);

function Art({ step }: { step: SetupStepId }): JSX.Element {
  switch (step) {
    case 'twostep':
      return (
        <g style={F}>
          <rect x="1" y="1" width="358" height="198" rx="10" fill={G.page} stroke={G.line} />
          <rect x="1" y="1" width="358" height="20" rx="10" fill={G.fill} />
          <rect x="1" y="12" width="358" height="9" fill={G.fill} />
          {[10, 19, 28].map((x) => <circle key={x} cx={x} cy="11" r="2.6" fill={G.line} />)}
          <rect x="42" y="5" width="276" height="12" rx="6" fill={G.page} />
          <text x="50" y="14" fontSize="7.5" fill={G.ink2}>myaccount.google.com/signinoptions/twosv</text>
          <text x="12" y="34" fontSize="9" fontWeight="600" fill={G.ink2}>Google Account</text>
          <line x1="1" y1="40" x2="359" y2="40" stroke={G.line} />
          <text x="12" y="62" fontSize="11" fontWeight="600" fill={G.ink}>2-Step Verification</text>
          <text x="12" y="78" fontSize="8" fill={G.ink2}>Add a second step to check it is you when you sign in.</text>
          <rect x="230" y="54" width="118" height="70" rx="8" fill={G.fill} />
          <rect x="274" y="62" width="30" height="54" rx="5" fill={G.page} stroke={G.line} />
          <rect x="280" y="74" width="18" height="10" rx="2" fill={G.blue} opacity="0.85" />
          <text x="289" y="81.5" fontSize="6" fontWeight="600" textAnchor="middle" fill={G.page}>YES</text>
          <Btn x={12} y={92} w={160} label="TURN ON 2-STEP VERIFICATION" />
          <line x1="12" y1="138" x2="348" y2="138" stroke={G.line} />
          <Lines x={12} y={150} ws={[200, 160, 180]} />
          <Mark x={12} y={92} w={160} h={20} />
        </g>
      );
    case 'personal':
      return (
        <Frame title="Personal mode onboarding" url="console.cloud.google.com/auth/overview/personal">
          <g>
            <Field x={12} y={74} w={170} label="Select project *" value="Create a new project ▾" />
            <Field x={12} y={112} w={170} label="Application type *" value="Desktop app ▾" />
            <Check x={12} y={146} />
            <text x="28" y="154" fontSize="8" fill={G.ink}>I agree to the user data policy</text>
            <rect x="200" y="66" width="148" height="116" rx="8" fill={G.page} stroke={G.line} />
            <text x="210" y="84" fontSize="9" fontWeight="600" fill={G.ink}>OAuth client created</text>
            <Lines x={210} y={94} ws={[120, 100, 110]} />
            <Btn x={210} y={152} w={96} label="DOWNLOAD JSON" primary={false} />
            <Mark x={12} y={144} w={14} h={14} />
            <Mark x={210} y={152} w={96} h={20} />
          </g>
        </Frame>
      );
    case 'api':
      return (
        <Frame title="Google Health API" url="console.cloud.google.com/apis/library/health.googleapis.com">
          <g>
            <rect x="12" y="68" width="40" height="40" rx="8" fill={G.fill} />
            <path d="M32 100c-6-5-12-9-12-15a6 6 0 0 1 12-2 6 6 0 0 1 12 2c0 6-6 10-12 15z" fill="#ea4335" opacity="0.85" />
            <text x="62" y="80" fontSize="8" fill={G.ink2}>Google</text>
            <text x="62" y="94" fontSize="8.5" fill={G.ink}>Read health and fitness data from Google Health.</text>
            <Btn x={62} y={110} w={62} label="ENABLE" />
            <Btn x={132} y={110} w={72} label="TRY THIS API" primary={false} />
            <line x1="12" y1="146" x2="348" y2="146" stroke={G.line} />
            <Lines x={12} y={156} ws={[180, 150, 200]} />
            <Mark x={104} y={24} w={96} h={12} />
            <Mark x={62} y={110} w={62} h={20} />
          </g>
        </Frame>
      );
    case 'file':
    default:
      return (
        <g style={F}>
          <rect x="1" y="1" width="358" height="198" rx="10" fill={G.page} stroke={G.line} />
          <rect x="1" y="1" width="358" height="24" rx="10" fill={G.fill} />
          <rect x="1" y="14" width="358" height="11" fill={G.fill} />
          <text x="14" y="17" fontSize="9" fontWeight="600" fill={G.ink2}>Downloads</text>
          {[['client_secret_8271…apps.googleusercontent.com.json', 'Just now'], ['lecture-notes.pdf', 'Yesterday'], ['photo.jpg', 'Monday']].map(([n, t], i) => (
            <g key={n}>
              <rect x="16" y={40 + i * 30} width="14" height="18" rx="2" fill={i ? G.fill : '#e8f0fe'} stroke={i ? G.line : G.blue} />
              <text x="38" y={52 + i * 30} fontSize="8.5" fill={G.ink} fontWeight={i ? 400 : 600}>{n}</text>
              <text x="300" y={52 + i * 30} fontSize="7.5" fill={G.ink2}>{t}</text>
            </g>
          ))}
          <Mark x={14} y={38} w={276} h={22} />
          <rect x="200" y="146" width="148" height="40" rx="8" fill="#12110d" />
          <circle cx="218" cy="166" r="8" fill={G.lime} />
          <path d="M214 166l3 3 5-6" fill="none" stroke="#12110d" strokeWidth="1.8" />
          <text x="232" y="163" fontSize="8.5" fontWeight="600" fill="#f4efe2">KRNL0 found your key</text>
          <text x="232" y="175" fontSize="7.5" fill="#a89f8a">Moving on by itself</text>
        </g>
      );
  }
}

export function ConsoleArt({ step }: { step: SetupStepId }): JSX.Element {
  return (
    <svg className="hw-setup-art" viewBox="0 0 360 200" role="img" aria-label="What to click on this Google page" preserveAspectRatio="xMidYMid meet">
      <Art step={step} />
    </svg>
  );
}
