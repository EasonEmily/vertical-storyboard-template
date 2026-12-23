import type { Metadata } from 'next';
import { SiteHeader, SiteFooter } from '@/components/site/SiteChrome';
import { recipeStyles } from '@/components/native/recipe-styles';
import { isPreviewDeployment, ogLocaleFor, siteConfig } from '@/lib/site-config';
import PrintButton from './PrintButton';
import styles from './worksheet.module.css';

const path = '/3-frame-vertical-storyboard-template/';
// The repository's default origin is a preview host. Keep this page's public URL stable there too.
const canonical = `https://verticalstoryboardtemplate.com${path}`;
const title = '3 Frame Vertical Storyboard Template — Match Cut Worksheet';
const description = 'Print a 3 frame vertical storyboard template with 9:16 drawing guides and two cut notes. Practice matching a moving subject’s position and direction between shots.';

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical },
  robots: isPreviewDeployment() ? { index: false, follow: false } : { index: true, follow: true },
  openGraph: {
    title, description, url: canonical, type: 'website',
    siteName: siteConfig.brandName, locale: ogLocaleFor(siteConfig.language),
  },
  icons: { icon: '/favicon.svg', apple: '/apple-touch-icon.png' },
  manifest: '/site.webmanifest',
};

const chromeConfig = {
  ...siteConfig,
  toolSpecs: undefined,
  runtimeRequirements: undefined,
  composition: undefined,
  routeCompositions: undefined,
};

const cuts = [
  {
    mark: 'A', from: 1,
    explanation: 'End shot 1 with the basket on the lower third. Start shot 2 there, still rising. The dashed outline shows the starting position.',
  },
  {
    mark: 'B', from: 2,
    explanation: 'Cut when the basket reaches the upper third. Start the closer view in shot 3 with the basket at that same height, moving up.',
  },
];

const shots = [
  { number: 1, label: 'Shot 1: The balloon rises to A, with its basket centered on the lower third.' },
  { number: 2, label: 'Shot 2: The basket starts at A and rises straight up to B on the upper third.' },
  { number: 3, label: 'Shot 3: A closer balloon starts with its basket at B and continues upward.' },
] as const;

function CutLabel({ cut }: { cut: typeof cuts[number] }) {
  return <span className={styles.cutLabel}>
    <span className={styles.letter}>{cut.mark}</span>
    Cut {cut.from} → {cut.from + 1}
  </span>;
}

// All balloon artwork is drawn relative to the center of the basket, not the envelope.
function Balloon({ y, scale, ghost = false }: { y: number; scale: number; ghost?: boolean }) {
  const envelope = 'M-10 -16C-14 -27 -35 -40 -35 -60C-35 -79 -21 -92 0 -92C21 -92 35 -79 35 -60C35 -40 14 -27 10 -16Z';
  return (
    <g transform={`translate(81 ${y}) scale(${scale})`} stroke='#123e38' strokeWidth='2.4' strokeLinejoin='round' fill='none'>
      <path d='M-9 -16L-6 -5M9 -16L6 -5' />
      {ghost ? (
        <path d={envelope} strokeDasharray='5 5' strokeWidth='2.8' />
      ) : (
        <>
          <path d={envelope} fill='#f16a43' />
          <path d='M-7 -16C-10 -30 -22 -42 -22 -61C-22 -79 -13 -91 0 -91C13 -91 22 -79 22 -61C22 -42 10 -30 7 -16Z' fill='#ffcc60' strokeWidth='1.5' />
          <path d='M-3 -16C-4 -30 -9 -46 -9 -63C-9 -80 -5 -90 0 -91C5 -90 9 -80 9 -63C9 -46 4 -30 3 -16Z' fill='#fff2c9' strokeWidth='1.3' />
          <path d='M-10 -16H10' strokeWidth='4' />
        </>
      )}
      <path d='M-8 -5H8L6 5H-6Z' fill={ghost ? '#fff' : '#123e38'} />
    </g>
  );
}

function FlightPanel({ shot }: { shot: typeof shots[number] }) {
  const n = shot.number;
  const sky = `flight-sky-${n}`;
  const top = n === 1 ? 164 : n === 2 ? 78 : 46;
  const bottom = n === 3 ? 116 : 213;
  return (
    <svg className={styles.flight} viewBox='0 0 162 288' role='img' aria-label={shot.label}>
      <defs>
        <linearGradient id={sky} x1='0' y1='0' x2='0' y2='1'>
          <stop stopColor={n === 3 ? '#94d6ce' : '#b0e5d9'} />
          <stop offset='1' stopColor='#fff1ca' />
        </linearGradient>
      </defs>
      <g className={styles.landscape}>
        <rect width='162' height='288' fill={`url(#${sky})`} />
        {n === 1 && <circle cx='108' cy='65' r='26' fill='#ffcf67' />}
        <g fill='#fff9e9'>
          <path transform={`translate(${n === 2 ? 86 : -14} ${n === 3 ? 128 : 53})`} d='M0 11Q4 1 16 5Q24 -13 41 1Q55 -3 60 11Z' />
          <path transform={`translate(${n === 1 ? 97 : -20} ${n === 3 ? 177 : 99})`} d='M0 8Q7 -3 18 2Q28 -12 43 0Q57 -5 65 8Z' />
        </g>
        {n < 3 ? (
          <g transform={`translate(0 ${n === 1 ? 0 : 38})`}>
            <path fill='#9ac4af' d='M0 208L27 171L59 204L105 165L162 211V288H0Z' />
            <path fill='#f7f6dc' d='M15 188L27 171L43 188L29 183L24 188ZM79 187L105 165L128 184L107 178L100 185L95 181Z' />
            <path fill='#4c9988' d='M0 198L58 229L104 204L130 211L162 187V288H0Z' />
            <path fill='#237868' d='M0 222Q44 216 91 249L162 217V288H0Z' />
            <path fill='#0d5147' d='M0 239Q67 274 162 237V288H0Z' />
            {[10, 27, 42, 123, 144, 156].map((x, i) => (
              <path key={x} transform={`translate(${x} ${i % 2 ? 250 : 258}) scale(${i % 2 ? 0.75 : 1})`} fill='#0a433c' d='M0 -32L-8 -16H-4L-12 0H-2V10H2V0H12L4 -16H8Z' />
            ))}
          </g>
        ) : (
          <>
            <path fill='#fff9e9' d='M0 205Q15 190 32 203Q52 177 70 207Q87 200 100 222Q118 200 134 214Q147 197 162 203V288H0Z' />
            <path fill='#c6e3d4' d='M0 246Q22 220 47 239Q78 224 93 251Q114 227 139 246L162 235V288H0Z' />
            <path fill='#fff9e9' d='M0 276Q33 251 68 272Q91 246 118 272Q143 259 162 263V288H0Z' />
          </>
        )}
      </g>
      {n === 2 && <Balloon y={192} scale={0.82} ghost />}
      <Balloon y={n === 1 ? 192 : 96} scale={n === 1 ? 0.69 : n === 2 ? 0.82 : 1} />
      {cuts.map(({ mark, from }) => {
        if (n !== from && n !== from + 1) return null;
        const y = from === 1 ? 192 : 96;
        return <g key={mark} transform={`translate(0 ${y})`}>
          <path d='M37 0H74' stroke='#fff' strokeWidth='4' />
          <path d='M37 0H74' stroke='#092f2b' strokeWidth='2.5' strokeDasharray='5 3' />
          <circle cx='22' r='16' fill='#092f2b' stroke='#fff' strokeWidth='1.5' />
          <text x='22' y='7.5' textAnchor='middle' fontFamily='Arial, sans-serif' fontSize='22' fontWeight='700' fill='white'>{mark}</text>
        </g>;
      })}
      <g fill='none' strokeLinecap='round' strokeLinejoin='round'>
        <path d={`M141 ${bottom}V${top}m-9 11l9 -11 9 11`} stroke='#fff' strokeWidth='8' />
        <path d={`M141 ${bottom}V${top}m-9 11l9 -11 9 11`} stroke='#092f2b' strokeWidth='4' />
      </g>
    </svg>
  );
}

function Example() {
  return <figure className={styles.example} aria-label='Match cut example: a rising hot air balloon'>
    <div className={styles.exampleTitle}>Example: A rising balloon</div>
    <div className={styles.sequence}>
      {shots.map(shot => <FlightPanel key={shot.number} shot={shot} />)}
    </div>
    <figcaption className={styles.captions}>
      {cuts.map(cut => <div key={cut.mark}>
        <CutLabel cut={cut} />
        <p>{cut.explanation}</p>
      </div>)}
    </figcaption>
  </figure>;
}

function DrawingFrame({ number }: { number: number }) {
  return <figure className={styles.shot}>
    <figcaption>Shot {number}<span>9:16</span></figcaption>
    <svg className={styles.frame} viewBox='0 0 180 320' role='img' aria-label={`Blank 9:16 drawing frame for shot ${number}, with a thirds grid and center mark`}>
      <rect x='1' y='1' width='178' height='318' fill='white' stroke='currentColor' strokeWidth='2' />
      <path className={styles.thirds} d='M60 2V318M120 2V318M2 106.667H178M2 213.333H178' fill='none' strokeDasharray='4 5' vectorEffect='non-scaling-stroke' />
      <path className={styles.ticks} d='M82 160H98M90 152V168M90 1V8M90 312V319M1 160H8M172 160H179M1 106.667H7M173 106.667H179M1 213.333H7M173 213.333H179' fill='none' strokeWidth='1.4' vectorEffect='non-scaling-stroke' />
    </svg>
  </figure>;
}

function Worksheet() {
  return <section className={styles.sheet} aria-labelledby='worksheet-title'>
    <div className={styles.drawing}>
      <div className={styles.sheetHeading}>
        <h2 id='worksheet-title'>Sketch your sequence</h2>
        <div className={styles.scene}>Scene<span /></div>
      </div>
      <p className={styles.instructions}>Pick one detail to track, such as a hand or a wheel. At each cut, mark this anchor where one shot ends and the next begins. Use the grid to match both positions. In shot 2, connect the two marks with a motion arrow.</p>
      <div className={styles.frames}>
        {shots.map(shot => <DrawingFrame key={shot.number} number={shot.number} />)}
      </div>
    </div>
    <div className={styles.notes}>
      {cuts.map(cut => <section className={styles.record} key={cut.mark} aria-labelledby={`cut-${cut.mark}`}>
        <h3 id={`cut-${cut.mark}`}><CutLabel cut={cut} /></h3>
        <div className={styles.fields}>
          {['Subject anchor', 'Motion direction', `Exit position · Shot ${cut.from}`, `Entry position · Shot ${cut.from + 1}`].map(field => (
            <div className={styles.field} key={field}>{field}</div>
          ))}
        </div>
      </section>)}
    </div>
  </section>;
}

export default function WorksheetPage() {
  return (
    <html lang='en' className={styles.document}>
      <head>
        <meta name='shipsite-version' content={process.env.NEXT_PUBLIC_SHIPSITE_VERSION_ID ?? 'unversioned'} />
        <meta name='theme-color' content={siteConfig.design.background} />
        {siteConfig.fontLinks?.map(href => <link key={href} rel='stylesheet' href={href} />)}
        <style data-shipsite-sheet='recipe' dangerouslySetInnerHTML={{ __html: recipeStyles }} />
      </head>
      <body data-composition='native-authored'>
        <SiteHeader config={chromeConfig} currentPath={path} />
        <main id='main' className={styles.main}>
          <div className={styles.layout}>
            <div className={styles.intro}>
              <div className={styles.kicker}>
                <svg width='22' height='22' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2' aria-hidden='true'>
                  <path d='M3 9V3H9M15 3H21V9M21 15V21H15M9 21H3V15M7 12H17M12 7V17' />
                </svg>
                Match cut practice
              </div>
              <h1>3 Frame Vertical Storyboard Template</h1>
              <p className={styles.lead}>Use this 3 frame vertical storyboard template to keep a moving subject from jumping across the screen. Match its position and direction through two cuts.</p>
              <div className={styles.actions}>
                <PrintButton />
                <a href='/#board'>Open storyboard editor <span aria-hidden='true'>→</span></a>
              </div>
              <p className={styles.printHint}>One landscape page · A4 or US Letter</p>
            </div>
            <Example />
            <Worksheet />
          </div>
        </main>
        <SiteFooter config={chromeConfig} />
      </body>
    </html>
  );
}
