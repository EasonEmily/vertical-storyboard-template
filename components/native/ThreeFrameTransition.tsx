import {Section} from '@/components/Layout';
import {SiteHeader,SiteFooter} from '@/components/site/SiteChrome';
import {uiStringsFor} from '@/lib/ui-strings';
import type {NativeRouteProps} from './registry';
import {Copy} from './Copy';

const FRAME_LABELS = ['Frame 1 · empty 9:16', 'Frame 2 · empty 9:16', 'Frame 3 · empty 9:16'];
const MARK_LABELS = ['Transition mark', 'Match mark'];
const MARK_KINDS = ['transition', 'match'] as const;

const PRACTICE_CSS = `
.practice-sheet{margin-top:1rem;overflow-x:auto;background:var(--surface,#fff);color:var(--text,#092f2b);border:2px solid var(--line,#48756b);border-radius:var(--radius,12px);padding:1.25rem}
.practice-board{display:grid;grid-template-columns:minmax(7.25rem,1fr) 5.25rem minmax(7.25rem,1fr) 5.25rem minmax(7.25rem,1fr);grid-template-areas:"f1 t f2 m f3" "c1 ct c2 cm c3";gap:.45rem .5rem;min-width:36rem;align-items:stretch}
.practice-cell[data-frame="1"]{grid-area:f1}.practice-cell[data-frame="2"]{grid-area:f2}.practice-cell[data-frame="3"]{grid-area:f3}
.practice-gutter-mark[data-mark="transition"]{grid-area:t}.practice-gutter-mark[data-mark="match"]{grid-area:m}
.practice-caption[data-for="1"]{grid-area:c1}.practice-caption[data-for="2"]{grid-area:c2}.practice-caption[data-for="3"]{grid-area:c3}
.practice-caption[data-for="transition"]{grid-area:ct}.practice-caption[data-for="match"]{grid-area:cm}
.practice-cell{position:relative;aspect-ratio:9/16;border:3px solid var(--text,#092f2b);background:#fff;color:var(--accent,#005548)}
.practice-gutter-mark{position:relative;min-height:12rem;color:var(--accent,#005548)}
.practice-cell svg,.practice-gutter-mark svg{position:absolute;inset:0;width:100%;height:100%;display:block}
.practice-ratio{position:absolute;left:.45rem;bottom:.35rem;font-size:.72rem;font-weight:700;letter-spacing:.04em;opacity:.55}
.practice-caption{margin:0;font-size:.78rem;font-weight:700;line-height:1.25;text-align:center}
@media print{.practice-sheet{overflow:visible;background:#fff}}
`;

function labelsFor(content: NativeRouteProps['content']) {
  const items = content.sections.find((section) => section.id === 'practice-sheet-labels')?.items ?? [];
  return {
    frames: [0, 2, 4].map((index, n) => items[index]?.title || FRAME_LABELS[n]),
    marks: [1, 3].map((index, n) => items[index]?.title || MARK_LABELS[n]),
  };
}

function FrameMarks() {
  return (
    <svg viewBox="0 0 90 160" preserveAspectRatio="none" aria-hidden="true">
      <path vectorEffect="non-scaling-stroke" d="M6 16V6h10M74 6h10v10M6 144v10h10M74 154h10v-10M45 68v24M33 80h24M0 40h8M82 40h8M0 80h8M82 80h8M0 120h8M82 120h8M45 0v8M45 152v8" fill="none" stroke="currentColor" strokeWidth="1.75" />
    </svg>
  );
}

function GutterMarks({kind}: {kind: 'transition' | 'match'}) {
  const d = kind === 'transition'
    ? 'M4 40h14M30 40h14M8 80H28M22 74l10 6-10 6M4 120h14M30 120h14'
    : 'M4 40h14M30 40h14M4 80h14M30 80h14M4 120h14M30 120h14M24 72l6 8-6 8-6-8z';
  return (
    <svg viewBox="0 0 48 160" preserveAspectRatio="none" aria-hidden="true">
      <path vectorEffect="non-scaling-stroke" d={d} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

function PracticeSheet({frames, marks}: {frames: string[]; marks: string[]}) {
  return (
    <div id="practice-sheet" className="practice-sheet" data-practice-sheet="three-frame-transition" role="group" aria-label="Three empty 9:16 frames with transition and match marks">
      <style>{PRACTICE_CSS}</style>
      <div className="practice-board">
        {frames.map((label, index) => (
          <div className="practice-cell" data-frame={index + 1} data-aspect="9:16" role="img" aria-label={`${label}. Alignment marks for screen position.`} key={`frame-${index}`}>
            <FrameMarks />
            <span className="practice-ratio" aria-hidden="true">9:16</span>
          </div>
        ))}
        {marks.map((label, index) => {
          const kind = MARK_KINDS[index] ?? 'match';
          return (
            <div className="practice-gutter-mark" data-mark={kind} role="img" aria-label={label} key={`mark-${kind}`}>
              <GutterMarks kind={kind} />
            </div>
          );
        })}
        {frames.map((label, index) => (
          <p className="practice-caption" data-for={index + 1} key={`frame-label-${index}`}>{label}</p>
        ))}
        {marks.map((label, index) => (
          <p className="practice-caption" data-for={MARK_KINDS[index] ?? 'match'} key={`mark-label-${index}`}>{label}</p>
        ))}
      </div>
    </div>
  );
}

export default function ThreeFrameTransition(props: NativeRouteProps) {
  const {content, config} = props;
  const ui = uiStringsFor(config.language);
  const {frames, marks} = labelsFor(content);
  return (
    <>
      <SiteHeader {...props} />
      <main id="main" className="inner practice">
        <Section level={1} band title={content.h1} lead={content.heroText}>
          <PracticeSheet frames={frames} marks={marks} />
        </Section>
        {content.sections.map((section) => <Copy key={section.id} s={section} />)}
        <Section><p><a className="return" href="/">{ui.start}</a></p></Section>
      </main>
      <SiteFooter {...props} />
    </>
  );
}
