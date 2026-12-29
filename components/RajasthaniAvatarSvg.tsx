'use client';

import { useId } from 'react';
import type { SaathiVoice } from '@/types/conversation';
import { REST_MOUTH, type MouthShape } from '@/lib/lip-sync';

export type AvatarExpressionState = 'waiting' | 'listening' | 'thinking' | 'speaking';

type RajasthaniAvatarSvgProps = {
  voice: SaathiVoice;
  mouth?: MouthShape;
  blinkAmount?: number;
  gazeX?: number;
  gazeY?: number;
  browLift?: number;
  headTilt?: number;
  headBob?: number;
  ornamentSway?: number;
  state?: AvatarExpressionState;
  compact?: boolean;
  className?: string;
  title?: string;
};

/**
 * Single canonical vector avatar for both the male and female AI Saathi.
 * Styled directly after the colorful Rajasthani bandhani couple illustration
 * and rigged for 60fps viseme lip-sync, eye blinking, gaze shifts, brow lifts,
 * mustache articulation, and subtle jhumka sway.
 */
export function RajasthaniAvatarSvg({
  voice,
  mouth = REST_MOUTH,
  blinkAmount = 0,
  gazeX = 0,
  gazeY = 0,
  browLift = 0,
  headTilt = 0,
  headBob = 0,
  ornamentSway = 0,
  state = 'waiting',
  compact = false,
  className,
  title,
}: RajasthaniAvatarSvgProps) {
  const uid = useId().replace(/:/g, '');

  const isMale = voice === 'male';
  const label =
    title ??
    (isMale
      ? 'Marwadi Saathi man in colorful bandhani turban and kurta'
      : 'Marwadi Saathi woman in red bandhani odhani, borla, nath, and jhumkas');

  // Eye geometry & smooth eyelid blink.
  const eyeScaleY = Math.max(0.06, 1 - blinkAmount * 0.94);
  const eyeShiftX = clamp(gazeX, -3.5, 3.5);
  const eyeShiftY = clamp(gazeY, -2.5, 2.5);

  // Dynamic brow lift driven by state + vocal emphasis.
  const stateBrow =
    state === 'listening' ? -2.2 : state === 'thinking' ? -1.4 : state === 'speaking' ? -1.0 : 0;
  const effectiveBrowY = stateBrow - browLift * 4.2;

  return (
    <svg
      viewBox={compact ? '22 18 276 276' : '0 0 320 320'}
      className={className}
      role={compact ? undefined : 'img'}
      aria-label={compact ? undefined : label}
      aria-hidden={compact ? true : undefined}
      fill="none"
    >
      <defs>
        <radialGradient id={`${uid}-skin`} cx="50%" cy="42%" r="60%">
          <stop offset="0%" stopColor="#F8BD84" />
          <stop offset="72%" stopColor="#EDA76D" />
          <stop offset="100%" stopColor="#E1955A" />
        </radialGradient>
        <linearGradient id={`${uid}-ear`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#EDA66B" />
          <stop offset="100%" stopColor="#DC8F54" />
        </linearGradient>
        <linearGradient id={`${uid}-silver`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#D6DCE0" />
          <stop offset="48%" stopColor="#A6AEB4" />
          <stop offset="100%" stopColor="#7C858C" />
        </linearGradient>
        <linearGradient id={`${uid}-mouth-in`} x1="50%" y1="0%" x2="50%" y2="100%">
          <stop offset="0%" stopColor="#3B0D12" />
          <stop offset="100%" stopColor="#731F25" />
        </linearGradient>
        <linearGradient id={`${uid}-vest`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#EBB44B" />
          <stop offset="100%" stopColor="#D5962E" />
        </linearGradient>
        <linearGradient id={`${uid}-odhani`} x1="50%" y1="0%" x2="50%" y2="100%">
          <stop offset="0%" stopColor="#AE121B" />
          <stop offset="55%" stopColor="#940E16" />
          <stop offset="100%" stopColor="#750A11" />
        </linearGradient>
        <linearGradient id={`${uid}-blouse`} x1="50%" y1="0%" x2="50%" y2="100%">
          <stop offset="0%" stopColor="#202875" />
          <stop offset="100%" stopColor="#13184F" />
        </linearGradient>
        <clipPath id={`${uid}-turban-clip`}>
          <path d="M52 126C42 96 68 58 112 44C138 35 182 35 208 44C252 58 278 96 268 126C250 132 214 128 160 116C106 128 70 132 52 126Z" />
        </clipPath>
        <clipPath id={`${uid}-odhani-clip`}>
          <path d="M54 316C48 262 50 165 62 115C74 68 114 42 160 42C206 42 246 68 258 115C270 165 272 262 266 316Z" />
        </clipPath>
      </defs>

      {isMale ? (
        <MaleAvatar
          uid={uid}
          mouth={mouth}
          eyeScaleY={eyeScaleY}
          eyeShiftX={eyeShiftX}
          eyeShiftY={eyeShiftY}
          effectiveBrowY={effectiveBrowY}
          headTilt={headTilt}
          headBob={headBob}
          blinkAmount={blinkAmount}
          state={state}
        />
      ) : (
        <FemaleAvatar
          uid={uid}
          mouth={mouth}
          eyeScaleY={eyeScaleY}
          eyeShiftX={eyeShiftX}
          eyeShiftY={eyeShiftY}
          effectiveBrowY={effectiveBrowY}
          headTilt={headTilt}
          headBob={headBob}
          ornamentSway={ornamentSway}
          blinkAmount={blinkAmount}
          state={state}
        />
      )}
    </svg>
  );
}

type CharacterProps = {
  uid: string;
  mouth: MouthShape;
  eyeScaleY: number;
  eyeShiftX: number;
  eyeShiftY: number;
  effectiveBrowY: number;
  headTilt: number;
  headBob: number;
  ornamentSway?: number;
  blinkAmount: number;
  state: AvatarExpressionState;
};

function MaleAvatar({
  uid,
  mouth,
  eyeScaleY,
  eyeShiftX,
  eyeShiftY,
  effectiveBrowY,
  headTilt,
  headBob,
  blinkAmount,
}: CharacterProps) {
  // Subtle mustache articulation driven by lip movement so upper-lip feels alive.
  const mustacheLift = -mouth.open * 2.4 - mouth.smile * 1.1 + mouth.lipPress * 1.1;
  const mustacheStretchX = 1 + (mouth.width - 1) * 0.14;
  const headTransform = `translate(0 ${headBob.toFixed(2)}) rotate(${headTilt.toFixed(2)} 160 198)`;

  return (
    <g>
      {/* Grounded shoulder / torso (does not rotate like head) */}
      <g>
        {/* Neck */}
        <path d="M138 214h44v40h-44z" fill={`url(#${uid}-skin)`} />
        <ellipse cx="160" cy="222" rx="26" ry="8" fill="#CE8049" opacity="0.45" />

        {/* White kurta base */}
        <path
          d="M78 320C82 268 106 246 138 242h44c32 4 56 26 60 78H78Z"
          fill="#F6F5F1"
          stroke="#40362E"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />

        {/* Golden-ochre Rajasthani jacket/vest panels */}
        <path
          d="M76 320C80 264 102 246 128 242c-6 26-2 54 14 78H76Z"
          fill={`url(#${uid}-vest)`}
          stroke="#593B17"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <path
          d="M244 320C240 264 218 246 192 242c6 26 2 54-14 78h66Z"
          fill={`url(#${uid}-vest)`}
          stroke="#593B17"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        {/* Subtle vest highlights */}
        <path d="M98 258c-9 18-13 38-14 58" stroke="#FAD078" strokeWidth="3" strokeLinecap="round" opacity="0.45" />
        <path d="M222 258c9 18 13 38 14 58" stroke="#FAD078" strokeWidth="3" strokeLinecap="round" opacity="0.45" />

        {/* Long thin silver chain */}
        <path
          d="M129 248C136 306 184 306 191 248"
          stroke={`url(#${uid}-silver)`}
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        <path
          d="M132 250C139 301 181 301 188 250"
          stroke="#E4EAEE"
          strokeWidth="1"
          strokeLinecap="round"
          opacity="0.7"
        />

        {/* Silver hansli (rigid neck choker with center notch) */}
        <path
          d="M131 236c0 11 12 18 26 19v-7c-10-1-18-5-19-12l-7 0Z"
          fill={`url(#${uid}-silver)`}
          stroke="#5C646B"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path
          d="M189 236c0 11-12 18-26 19v-7c10-1 18-5 19-12l7 0Z"
          fill={`url(#${uid}-silver)`}
          stroke="#5C646B"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path d="M133 238c1 8 10 13 23 14" stroke="#E8EDF0" strokeWidth="1.4" opacity="0.7" />
        <path d="M187 238c-1 8-10 13-23 14" stroke="#E8EDF0" strokeWidth="1.4" opacity="0.7" />
      </g>

      {/* Animated Head Group */}
      <g transform={headTransform}>
        {/* Ears */}
        <ellipse cx="78" cy="162" rx="19" ry="24" fill={`url(#${uid}-ear)`} stroke="#8B4D2B" strokeWidth="1.9" />
        <path d="M72 151c6-4 13 1 12 12-1 8-6 12-10 10" stroke="#C57743" strokeWidth="2.3" strokeLinecap="round" />
        <ellipse cx="242" cy="162" rx="19" ry="24" fill={`url(#${uid}-ear)`} stroke="#8B4D2B" strokeWidth="1.9" />
        <path d="M248 151c-6-4-13 1-12 12 1 8 6 12 10 10" stroke="#C57743" strokeWidth="2.3" strokeLinecap="round" />

        {/* Face shape */}
        <path
          d="M84 148c0-44 33-74 76-74s76 30 76 74c0 46-32 84-76 84s-76-38-76-84Z"
          fill={`url(#${uid}-skin)`}
          stroke="#8B4D2B"
          strokeWidth="2.1"
        />

        {/* Subtle warm cheek glow */}
        <ellipse cx="114" cy="175" rx="13" ry="7.5" fill="#E98667" opacity="0.22" />
        <ellipse cx="206" cy="175" rx="13" ry="7.5" fill="#E98667" opacity="0.22" />

        {/* Classic cheek beauty mark (mole) on viewer's left */}
        <circle cx="109" cy="173" r="2.7" fill="#171210" />

        {/* Eyebrows */}
        <g transform={`translate(0 ${effectiveBrowY.toFixed(2)})`}>
          <path
            d="M111 130c8-9 22-10 31-3"
            stroke="#16110F"
            strokeWidth="6.2"
            strokeLinecap="round"
          />
          <path
            d="M178 127c9-7 23-6 31 3"
            stroke="#16110F"
            strokeWidth="6.2"
            strokeLinecap="round"
          />
        </g>

        {/* Left & Right Eyes with smooth blinking & subtle gaze */}
        {[128, 192].map((cx, i) => (
          <g key={cx} transform={`translate(${cx} 150)`}>
            <g transform={`scale(1 ${eyeScaleY.toFixed(3)})`}>
              <circle cx={eyeShiftX * 0.4} cy={eyeShiftY * 0.4} r="13" fill="#120F0E" />
              <circle cx={-3.8 + eyeShiftX} cy={-3.8 + eyeShiftY} r="4.6" fill="#FFFFFF" />
              <circle cx={4.2 + eyeShiftX * 0.8} cy={4.1 + eyeShiftY * 0.8} r="1.8" fill="#FFFFFF" opacity="0.82" />
            </g>
            {blinkAmount > 0.6 && (
              <path
                d={i === 0 ? 'M-13 1c7 6 19 6 26 0' : 'M-13 1c7 6 19 6 26 0'}
                stroke="#2C1D15"
                strokeWidth="3.2"
                strokeLinecap="round"
                opacity={clamp((blinkAmount - 0.5) * 2, 0, 1)}
              />
            )}
          </g>
        ))}

        {/* Small curved nose with nostrils */}
        <path
          d="M150 170c3 5.5 17 5.5 20 0"
          stroke="#C87A45"
          strokeWidth="2.3"
          strokeLinecap="round"
        />
        <circle cx="151" cy="168.5" r="1.7" fill="#47281A" />
        <circle cx="169" cy="168.5" r="1.7" fill="#47281A" />

        {/* Live viseme-animated mouth positioned clearly below mustache arch */}
        <MouthRig
          uid={uid}
          cx={160}
          cy={205}
          mouth={mouth}
          isMale
        />

        {/* Iconic curled black handlebar mustache — raised slightly so mouth & teeth stay clearly visible during speech */}
        <g transform={`translate(160 177) scale(${mustacheStretchX.toFixed(3)} 1) translate(-160 ${(-183 + mustacheLift).toFixed(2)})`}>
          <path
            d="M160 180C149 170 130 171 116 179C102 187 89 185 85 177C83 172 88 168 91 172C84 167 74 173 78 185C83 198 103 204 123 197C139 191 151 187 160 188C169 187 181 191 197 197C217 204 237 198 242 185C246 173 236 167 229 172C232 168 237 172 235 177C231 185 218 187 204 179C190 171 171 170 160 180Z"
            fill="#0D0A09"
            stroke="#050404"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          {/* Gloss highlight along mustache arch */}
          <path
            d="M126 178c9-4 20-3 28 3"
            stroke="#393330"
            strokeWidth="2.4"
            strokeLinecap="round"
            opacity="0.55"
          />
          <path
            d="M166 181c8-6 19-7 28-3"
            stroke="#393330"
            strokeWidth="2.4"
            strokeLinecap="round"
            opacity="0.55"
          />
        </g>

        {/* Colorful Layered Rajasthani Bandhani Turban (Pagdi/Safa) */}
        <g>
          {/* Base silhouette with outline */}
          <path
            d="M52 126C42 96 68 58 112 44C138 35 182 35 208 44C252 58 278 96 268 126C250 132 214 128 160 116C106 128 70 132 52 126Z"
            fill="#8C1622"
          />

          <g clipPath={`url(#${uid}-turban-clip)`}>
            {/* Left sweeping folds (back to front) */}
            <path d="M35 104C62 84 106 72 162 72L144 40C92 42 54 64 35 104Z" fill="#0D3482" stroke="#1B1918" strokeWidth="1.8" />
            <path d="M32 118C68 95 112 81 170 79L156 54C102 58 58 76 32 118Z" fill="#178A2D" stroke="#1B1918" strokeWidth="1.8" />
            <path d="M40 132C78 104 128 84 182 70L168 48C114 64 68 88 40 132Z" fill="#E86B1A" stroke="#1B1918" strokeWidth="1.8" />
            <path d="M62 135C98 110 144 92 206 78L192 54C132 70 86 92 62 135Z" fill="#8E1622" stroke="#1B1918" strokeWidth="1.8" />
            <path d="M88 135C120 114 166 96 226 84L214 62C154 76 112 96 88 135Z" fill="#F2A923" stroke="#1B1918" strokeWidth="1.8" />

            {/* Right overlapping sweeping folds */}
            <path d="M286 106C256 80 212 64 156 56L172 34C224 42 264 66 286 106Z" fill="#8E1622" stroke="#1B1918" strokeWidth="1.8" />
            <path d="M288 122C250 92 202 72 146 58L160 36C216 50 262 76 288 122Z" fill="#0E3484" stroke="#1B1918" strokeWidth="1.8" />
            <path d="M276 135C238 102 186 78 126 60L142 38C202 58 248 84 276 135Z" fill="#F2A923" stroke="#1B1918" strokeWidth="1.8" />
            <path d="M262 137C220 108 168 84 102 68L116 46C182 62 232 88 262 137Z" fill="#178A2D" stroke="#1B1918" strokeWidth="1.8" />
            <path d="M242 138C198 112 142 90 78 78L94 56C158 70 210 92 242 138Z" fill="#E86B1A" stroke="#1B1918" strokeWidth="1.8" />

            {/* Center front crisp crossing bands (green over orange over blue) */}
            <path d="M52 134C96 102 148 82 214 68L226 88C166 102 114 120 76 142Z" fill="#178A2D" stroke="#1B1918" strokeWidth="1.8" />
            <path d="M62 136C106 108 158 88 228 74L236 92C174 106 122 122 86 144Z" fill="#0D3482" stroke="#1B1918" strokeWidth="1.5" opacity="0.9" />
            <path d="M168 126C198 104 232 90 270 86L278 112C242 114 206 124 176 138Z" fill="#8C1622" stroke="#1B1918" strokeWidth="1.8" />
            <path d="M150 120C188 94 226 78 268 74L274 96C236 100 198 112 162 132Z" fill="#178A2D" stroke="#1B1918" strokeWidth="1.8" />
            <path d="M100 128C144 96 196 76 254 66L262 84C206 94 156 112 114 138Z" fill="#F2A923" stroke="#1B1918" strokeWidth="1.8" />
            <path d="M48 124C92 94 148 76 218 76L212 96C150 98 98 112 58 136Z" fill="#E86B1A" stroke="#1B1918" strokeWidth="1.8" />

            {/* White Bandhani dot motifs across turban folds */}
            <g stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" strokeDasharray="0.1 6.8" opacity="0.92">
              <path d="M62 88c24-18 52-28 84-30" />
              <path d="M84 68c26-14 54-19 82-18" />
              <path d="M162 56c28 8 56 22 82 40" />
              <path d="M142 66c30 10 60 26 86 46" />
              <path d="M116 78c32 10 66 26 98 48" />
              <path d="M72 116c28-14 58-24 90-28" />
              <path d="M174 110c24-12 50-18 78-16" />
              <path d="M188 94c22-10 46-14 70-12" />
              <path d="M98 102c28-12 58-20 90-22" />
              <path d="M198 120c18-6 36-8 56-6" />
            </g>
            {/* Extra diagonal white bandhani wave lines */}
            <g stroke="#FFF8E6" strokeWidth="1.7" strokeLinecap="round" strokeDasharray="0.1 5.2" opacity="0.82">
              <path d="M58 102c22-14 48-24 76-28" />
              <path d="M126 52c26 6 52 18 76 34" />
              <path d="M150 44c26 6 54 18 82 34" />
              <path d="M88 122c30-16 62-26 96-30" />
              <path d="M194 74c20 4 40 12 60 24" />
            </g>
          </g>

          {/* Clean outer turban contour */}
          <path
            d="M52 126C42 96 68 58 112 44C138 35 182 35 208 44C252 58 278 96 268 126C250 132 214 128 160 116C106 128 70 132 52 126Z"
            stroke="#3B2314"
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          {/* Subtle turban brow shadow onto forehead */}
          <path
            d="M78 124c28-6 56-8 82-12 26 4 54 6 82 12"
            stroke="#C47843"
            strokeWidth="5"
            opacity="0.32"
            strokeLinecap="round"
          />
        </g>
      </g>
    </g>
  );
}

function FemaleAvatar({
  uid,
  mouth,
  eyeScaleY,
  eyeShiftX,
  eyeShiftY,
  effectiveBrowY,
  headTilt,
  headBob,
  ornamentSway = 0,
  blinkAmount,
}: CharacterProps) {
  const headTransform = `translate(0 ${headBob.toFixed(2)}) rotate(${headTilt.toFixed(2)} 160 198)`;
  const earringRotate = (ornamentSway * 7.5 - headTilt * 0.7).toFixed(2);
  const blushOpacity = (0.38 + mouth.smile * 0.14).toFixed(2);

  return (
    <g>
      {/* Back Crimson Bandhani Odhani (veil drape behind shoulders) */}
      <g>
        <path
          d="M54 316C48 262 50 165 62 115C74 68 114 42 160 42C206 42 246 68 258 115C270 165 272 262 266 316Z"
          fill={`url(#${uid}-odhani)`}
          stroke="#59070C"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />

        <g clipPath={`url(#${uid}-odhani-clip)`}>
          {/* White Bandhani dotted wave patterns */}
          <g stroke="#FFF8EB" strokeWidth="2.1" strokeLinecap="round" strokeDasharray="0.1 6.4" opacity="0.9">
            <path d="M74 102c18-32 48-50 86-50s68 18 86 50" />
            <path d="M64 152c2-36 16-66 38-82" />
            <path d="M256 152c-2-36-16-66-38-82" />
            <path d="M58 206c8-24 14-56 14-90" />
            <path d="M262 206c-8-24-14-56-14-90" />
            <path d="M56 266c12-16 18-40 16-70" />
            <path d="M264 266c-12-16-18-40-16-70" />
            <path d="M84 126c16-38 42-56 76-56s60 18 76 56" />
          </g>
          {/* Extra lush inner bandhani dot arcs */}
          <g stroke="#FFEFC9" strokeWidth="1.7" strokeLinecap="round" strokeDasharray="0.1 5.4" opacity="0.78">
            <path d="M68 134c6-24 16-44 30-56" />
            <path d="M252 134c-6-24-16-44-30-56" />
            <path d="M62 240c6-22 10-48 10-76" />
            <path d="M258 240c-6-22-10-48-10-76" />
            <path d="M68 292c6-18 8-40 8-62" />
            <path d="M252 292c-6-18-8-40-8-62" />
          </g>

          {/* Small decorative Bandhani green & golden-orange leaf/dot motifs */}
          {[
            { x: 96, y: 74, r: -30, c: '#23943C' },
            { x: 224, y: 74, r: 30, c: '#23943C' },
            { x: 76, y: 120, r: -18, c: '#F59F24' },
            { x: 244, y: 120, r: 18, c: '#F59F24' },
            { x: 66, y: 176, r: -10, c: '#23943C' },
            { x: 254, y: 176, r: 10, c: '#23943C' },
            { x: 66, y: 228, r: -6, c: '#F59F24' },
            { x: 254, y: 228, r: 6, c: '#F59F24' },
            { x: 160, y: 50, r: 0, c: '#F59F24' },
          ].map((m, idx) => (
            <g key={idx} transform={`translate(${m.x} ${m.y}) rotate(${m.r})`}>
              <ellipse rx="8" ry="4.5" fill={m.c} stroke="#FFF4D8" strokeWidth="1.2" strokeDasharray="1.8 1.8" />
              <circle r="1.4" fill="#FFF4D8" />
            </g>
          ))}
        </g>

        {/* Dark shadow inside hood behind hair & head */}
        <path
          d="M78 240C72 184 82 110 112 84C132 68 188 68 208 84C238 110 248 184 242 240Z"
          fill="#26141A"
        />
      </g>

      {/* Torso / Neck / Royal Navy Blouse & Silver Coin Jewelry */}
      <g>
        {/* Neck */}
        <path d="M140 212h40v34h-40z" fill={`url(#${uid}-skin)`} />
        <ellipse cx="160" cy="219" rx="24" ry="7.5" fill="#CF814B" opacity="0.45" />

        {/* Navy / indigo blouse */}
        <path
          d="M84 320C90 264 114 236 160 236s70 28 76 84H84Z"
          fill={`url(#${uid}-blouse)`}
          stroke="#0E123B"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />

        {/* Delicate beaded silver collar choker */}
        <path
          d="M129 234c18 14 44 14 62 0"
          stroke={`url(#${uid}-silver)`}
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        <path
          d="M132 238c16 11 40 11 56 0"
          stroke="#DFE5E9"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeDasharray="0.1 6"
        />

        {/* Broad crescent silver hansli necklace */}
        <path
          d="M119 246c18 32 64 32 82 0l-6-3c-16 25-54 25-70 0l-6 3Z"
          fill={`url(#${uid}-silver)`}
          stroke="#565F67"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        <path d="M126 248c16 24 52 24 68 0" stroke="#EEF3F6" strokeWidth="1.4" opacity="0.65" />

        {/* Long silver coin/ghungroo pendant necklace */}
        <path
          d="M106 252c14 54 94 54 108 0"
          stroke={`url(#${uid}-silver)`}
          strokeWidth="2.2"
        />
        {[
          { x: 108, y: 266 },
          { x: 118, y: 281 },
          { x: 132, y: 292 },
          { x: 146, y: 298 },
          { x: 160, y: 300 },
          { x: 174, y: 298 },
          { x: 188, y: 292 },
          { x: 202, y: 281 },
          { x: 212, y: 266 },
        ].map((coin, idx) => (
          <g key={idx} transform={`translate(${coin.x} ${coin.y})`}>
            <circle cy="7" r="5" fill={`url(#${uid}-silver)`} stroke="#4C555E" strokeWidth="1" />
            <circle cx="-1.5" cy="5.5" r="1.4" fill="#FFFFFF" opacity="0.55" />
            <path d="M0 0v2.5" stroke="#B6BDC3" strokeWidth="1.4" />
          </g>
        ))}

        {/* Small inner blouse collar trim dots */}
        <circle cx="102" cy="288" r="2.2" fill="#8E969E" opacity="0.7" />
        <circle cx="218" cy="288" r="2.2" fill="#8E969E" opacity="0.7" />
      </g>

      {/* Animated Head Group */}
      <g transform={headTransform}>
        {/* Sleek parted dark hair framing the face */}
        <path
          d="M84 152C82 104 114 70 160 70C206 70 238 104 236 152C236 184 226 206 218 214H102C94 206 84 184 84 152Z"
          fill="#1B191C"
        />

        {/* Ears */}
        <ellipse cx="90" cy="166" rx="11" ry="18" fill={`url(#${uid}-ear)`} stroke="#8B4D2B" strokeWidth="1.6" />
        <ellipse cx="230" cy="166" rx="11" ry="18" fill={`url(#${uid}-ear)`} stroke="#8B4D2B" strokeWidth="1.6" />

        {/* Layered Silver Jhumka Earrings (gently sway!) */}
        <g transform={`translate(90 180) rotate(${earringRotate})`}>
          <path d="M0 0v6" stroke="#D5DCE0" strokeWidth="2.2" />
          <circle cy="9" r="5" fill={`url(#${uid}-silver)`} stroke="#4C545C" strokeWidth="1.1" />
          <path d="M-8 22h16l-3-9h-10l-3 9Z" fill={`url(#${uid}-silver)`} stroke="#4C545C" strokeWidth="1.1" strokeLinejoin="round" />
          <path d="M-11 33h22l-4-10h-14l-4 10Z" fill={`url(#${uid}-silver)`} stroke="#4C545C" strokeWidth="1.1" strokeLinejoin="round" />
          <path d="M-9 35h18" stroke="#E8EDF0" strokeWidth="2.6" strokeLinecap="round" strokeDasharray="0.1 4.2" />
        </g>
        <g transform={`translate(230 180) rotate(${earringRotate})`}>
          <path d="M0 0v6" stroke="#D5DCE0" strokeWidth="2.2" />
          <circle cy="9" r="5" fill={`url(#${uid}-silver)`} stroke="#4C545C" strokeWidth="1.1" />
          <path d="M-8 22h16l-3-9h-10l-3 9Z" fill={`url(#${uid}-silver)`} stroke="#4C545C" strokeWidth="1.1" strokeLinejoin="round" />
          <path d="M-11 33h22l-4-10h-14l-4 10Z" fill={`url(#${uid}-silver)`} stroke="#4C545C" strokeWidth="1.1" strokeLinejoin="round" />
          <path d="M-9 35h18" stroke="#E8EDF0" strokeWidth="2.6" strokeLinecap="round" strokeDasharray="0.1 4.2" />
        </g>

        {/* Face shape */}
        <path
          d="M93 156c0-42 30-72 67-72s67 30 67 72c0 43-30 72-67 72s-67-29-67-72Z"
          fill={`url(#${uid}-skin)`}
          stroke="#8B4D2B"
          strokeWidth="2"
        />

        {/* Hair parting sweep across forehead */}
        <path
          d="M93 144C97 104 124 82 160 80C136 86 108 106 93 144Z"
          fill="#1B191C"
        />
        <path
          d="M227 144C223 104 196 82 160 80C184 86 212 106 227 144Z"
          fill="#1B191C"
        />
        {/* Soft glossy hair streaks */}
        <path d="M108 108c10-12 24-20 40-23" stroke="#535156" strokeWidth="2.2" strokeLinecap="round" opacity="0.55" />
        <path d="M212 108c-10-12-24-20-40-23" stroke="#535156" strokeWidth="2.2" strokeLinecap="round" opacity="0.55" />

        {/* Silver Rajasthani Borla (Maang Tikka) */}
        <path d="M160 66v14" stroke="#BFC6CC" strokeWidth="2.4" />
        <circle cx="160" cy="84" r="9.5" fill={`url(#${uid}-silver)`} stroke="#4C545C" strokeWidth="1.4" />
        <circle cx="160" cy="84" r="5.5" fill="none" stroke="#EDF2F5" strokeWidth="1.3" strokeDasharray="1.8 1.8" />
        <circle cx="157.5" cy="81.5" r="2" fill="#FFFFFF" opacity="0.65" />

        {/* Rosy blush cheeks */}
        <ellipse cx="116" cy="180" rx="14" ry="8.5" fill="#EF857A" opacity={blushOpacity} />
        <ellipse cx="204" cy="180" rx="14" ry="8.5" fill="#EF857A" opacity={blushOpacity} />

        {/* Small red bindi */}
        <circle cx="160" cy="127" r="3.4" fill="#CE1118" stroke="#850B10" strokeWidth="0.6" />

        {/* Graceful arched eyebrows */}
        <g transform={`translate(0 ${effectiveBrowY.toFixed(2)})`}>
          <path
            d="M114 140c8-8 22-8 31-1"
            stroke="#161210"
            strokeWidth="3.8"
            strokeLinecap="round"
          />
          <path
            d="M175 139c9-7 23-7 31 1"
            stroke="#161210"
            strokeWidth="3.8"
            strokeLinecap="round"
          />
        </g>

        {/* Left & Right Eyes with delicate curved eyelashes & smooth blinking */}
        {[130, 190].map((cx, idx) => (
          <g key={cx} transform={`translate(${cx} 159)`}>
            {/* Lashes */}
            {blinkAmount < 0.7 && (
              <g opacity={clamp(1 - blinkAmount * 1.15, 0, 1)}>
                {idx === 0 ? (
                  <>
                    <path d="M-11 -6l-6 -5" stroke="#141010" strokeWidth="2.1" strokeLinecap="round" />
                    <path d="M-13 -1l-6 -2" stroke="#141010" strokeWidth="2.1" strokeLinecap="round" />
                    <path d="M-12 4l-5 1" stroke="#141010" strokeWidth="1.9" strokeLinecap="round" />
                  </>
                ) : (
                  <>
                    <path d="M11 -6l6 -5" stroke="#141010" strokeWidth="2.1" strokeLinecap="round" />
                    <path d="M13 -1l6 -2" stroke="#141010" strokeWidth="2.1" strokeLinecap="round" />
                    <path d="M12 4l5 1" stroke="#141010" strokeWidth="1.9" strokeLinecap="round" />
                  </>
                )}
              </g>
            )}
            <g transform={`scale(1 ${eyeScaleY.toFixed(3)})`}>
              <circle cx={eyeShiftX * 0.4} cy={eyeShiftY * 0.4} r="12.2" fill="#120F0E" />
              <circle cx={-3.5 + eyeShiftX} cy={-3.6 + eyeShiftY} r="4.4" fill="#FFFFFF" />
              <circle cx={4.0 + eyeShiftX * 0.8} cy={3.8 + eyeShiftY * 0.8} r="1.7" fill="#FFFFFF" opacity="0.82" />
            </g>
            {blinkAmount > 0.6 && (
              <path
                d="M-12 1c6 6 18 6 24 0"
                stroke="#231612"
                strokeWidth="3"
                strokeLinecap="round"
                opacity={clamp((blinkAmount - 0.5) * 2, 0, 1)}
              />
            )}
          </g>
        ))}

        {/* Small delicate nose */}
        <path d="M154 174c2 4.5 10 4.5 12 0" stroke="#C67844" strokeWidth="2.1" strokeLinecap="round" />

        {/* Live viseme-animated red-lipped mouth */}
        <MouthRig
          uid={uid}
          cx={160}
          cy={195}
          mouth={mouth}
          isMale={false}
        />

        {/* Traditional 3-dot Rajasthani chin tattoo (til) */}
        <g fill="#231B19">
          <circle cx="155" cy="217" r="1.45" />
          <circle cx="165" cy="217" r="1.45" />
          <circle cx="160" cy="222" r="1.45" />
        </g>

        {/* Large silver nath (nose ring) with fine beaded chain sweeping to ear */}
        <g>
          <path
            d="M191 178c16 0 28-5 37-14"
            stroke="#9FA6AC"
            strokeWidth="1.35"
            strokeDasharray="1.8 1.8"
          />
          <circle cx="179" cy="180" r="12.5" fill="none" stroke={`url(#${uid}-silver)`} strokeWidth="2.6" />
          <circle cx="179" cy="180" r="13.5" fill="none" stroke="#E4EAEE" strokeWidth="1" strokeDasharray="1.6 3.1" opacity="0.85" />
          <circle cx="168" cy="173" r="1.8" fill="#5A636B" />
        </g>
      </g>
    </g>
  );
}

/**
 * Shared real-time viseme mouth renderer for both male & female avatars.
 * Smoothly morphs jaw openness, lip rounding/width, upper teeth, tongue tip,
 * and bilabial closure (`lipPress`) at 60fps from live speech acoustics.
 */
function MouthRig({
  uid,
  cx,
  cy,
  mouth,
  isMale,
}: {
  uid: string;
  cx: number;
  cy: number;
  mouth: MouthShape;
  isMale: boolean;
}) {
  const halfW = (isMale ? 18.5 : 16.0) * mouth.width;
  const openH = (isMale ? 7.2 : 6.4) + mouth.open * (isMale ? 21 : 17.5);
  const closedFactor = clamp(1 - mouth.open * 4.5, 0, 1);
  const isPressed = mouth.lipPress > 0.45 && mouth.open < 0.14;

  // Inner cavity curves: upper edge stays clean & arched above bottom drop.
  const topY = cy - openH * (isMale ? 0.36 : 0.36) - mouth.open * 2.2;
  const botY = cy + openH * (isMale ? 0.78 : 0.8) + mouth.open * 3.4;
  const cornerLift = mouth.smile * (3.2 + closedFactor * 2.2);
  const cornerY = cy - cornerLift * 0.55;
  const midTopY = isPressed ? cy : topY + closedFactor * 0.6;
  const midBotY = botY;

  const mouthPath = [
    `M ${(cx - halfW).toFixed(2)} ${cornerY.toFixed(2)}`,
    `Q ${cx} ${midTopY.toFixed(2)} ${(cx + halfW).toFixed(2)} ${cornerY.toFixed(2)}`,
    `Q ${cx} ${midBotY.toFixed(2)} ${(cx - halfW).toFixed(2)} ${cornerY.toFixed(2)}`,
    'Z',
  ].join(' ');

  // Crisp upper teeth band positioned neatly inside upper mouth rim.
  const showTeeth = !isPressed && (mouth.teeth > 0.08 || closedFactor > 0.55);
  const teethStrength = closedFactor > 0.55 ? Math.max(mouth.teeth, 0.9) : mouth.teeth;
  const maxTeethH = Math.max(2.6, (midBotY - midTopY) * 0.42);
  const teethHeight = Math.min(maxTeethH, 2.2 + teethStrength * 4.6);
  const teethHalfW = halfW * 0.88;
  const teethTopY = Math.min(cornerY, midTopY) - 1.2;
  const teethPath = [
    `M ${(cx - teethHalfW).toFixed(2)} ${teethTopY.toFixed(2)}`,
    `L ${(cx + teethHalfW).toFixed(2)} ${teethTopY.toFixed(2)}`,
    `L ${(cx + teethHalfW * 0.92).toFixed(2)} ${(midTopY + teethHeight + 1.0).toFixed(2)}`,
    `Q ${cx} ${(midTopY + teethHeight + 2.4).toFixed(2)} ${(cx - teethHalfW * 0.92).toFixed(2)} ${(midTopY + teethHeight + 1.0).toFixed(2)}`,
    'Z',
  ].join(' ');

  // Pink tongue dome inside lower mouth cavity.
  const showTongue = !isPressed && mouth.open > 0.14 && mouth.tongue > 0.08;
  const tongueRise = mouth.tongue * Math.max(4, (midBotY - midTopY) * 0.42);
  const tongueW = halfW * 0.64;
  const tongueY = midBotY - tongueRise * 0.45;

  const lipColor = isMale ? '#A94F3E' : '#BE1F29';
  const lipStroke = isMale ? '#6E2A22' : '#7D0E16';
  const upperLipThickness = isMale ? 1.1 : 2.5;
  const lowerLipThickness = isMale ? 1.4 : 2.9;

  return (
    <g>
      <defs>
        <clipPath id={`${uid}-mclip`}>
          <path d={mouthPath} />
        </clipPath>
      </defs>

      {isPressed ? (
        // Pressed bilabial closure (m / b / p / म / ब / प)
        <g>
          <path
            d={`M ${(cx - halfW * 0.92).toFixed(2)} ${(cy + 0.6).toFixed(2)} Q ${cx} ${(cy + 2.2).toFixed(2)} ${(cx + halfW * 0.92).toFixed(2)} ${(cy + 0.6).toFixed(2)}`}
            stroke={lipColor}
            strokeWidth={isMale ? 3.2 : 5.2}
            strokeLinecap="round"
          />
          <path
            d={`M ${(cx - halfW * 0.88).toFixed(2)} ${(cy + 0.6).toFixed(2)} Q ${cx} ${(cy + 1.8).toFixed(2)} ${(cx + halfW * 0.88).toFixed(2)} ${(cy + 0.6).toFixed(2)}`}
            stroke="#4D1116"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </g>
      ) : (
        <g>
          {/* Inner mouth cavity */}
          <path d={mouthPath} fill={`url(#${uid}-mouth-in)`} />

          <g clipPath={`url(#${uid}-mclip)`}>
            {/* Subtle tongue */}
            {showTongue && (
              <ellipse
                cx={cx}
                cy={tongueY + 2.2}
                rx={tongueW}
                ry={Math.max(4.2, tongueRise * 0.72 + 2.2)}
                fill="#E86E72"
              />
            )}
            {/* Crisp upper teeth */}
            {showTeeth && (
              <path
                d={teethPath}
                fill="#FFFFFF"
                opacity={clamp(0.65 + teethStrength * 0.35, 0, 1)}
              />
            )}
            {/* Hint of lower teeth on wide sibilants/smiles */}
            {mouth.open > 0.3 && mouth.teeth > 0.55 && (
              <ellipse
                cx={cx}
                cy={midBotY - 1.4}
                rx={halfW * 0.48}
                ry={2.8}
                fill="#F7F8FA"
                opacity="0.82"
              />
            )}
          </g>

          {/* Outer sculpted lips */}
          {!isMale && (
            // Upper cupid's bow for female red lipstick
            <path
              d={`M ${(cx - halfW).toFixed(2)} ${cornerY.toFixed(2)} Q ${(cx - halfW * 0.42).toFixed(2)} ${(midTopY - 3.6).toFixed(2)} ${cx} ${(midTopY - 1.2).toFixed(2)} Q ${(cx + halfW * 0.42).toFixed(2)} ${(midTopY - 3.6).toFixed(2)} ${(cx + halfW).toFixed(2)} ${cornerY.toFixed(2)}`}
              stroke={lipColor}
              strokeWidth={upperLipThickness}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
          <path
            d={`M ${(cx - halfW).toFixed(2)} ${cornerY.toFixed(2)} Q ${cx} ${(midBotY + 0.8).toFixed(2)} ${(cx + halfW).toFixed(2)} ${cornerY.toFixed(2)}`}
            stroke={lipColor}
            strokeWidth={lowerLipThickness}
            strokeLinecap="round"
          />
          <path d={mouthPath} stroke={lipStroke} strokeWidth={isMale ? 1.05 : 1.2} strokeLinejoin="round" />
          {/* Soft lower lip gloss highlight */}
          {!isMale && (
            <ellipse
              cx={cx}
              cy={midBotY + 0.9}
              rx={Math.max(3, halfW * 0.28)}
              ry="1.15"
              fill="#F79DA3"
              opacity="0.58"
            />
          )}
        </g>
      )}
    </g>
  );
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
