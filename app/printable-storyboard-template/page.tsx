import type { Metadata } from "next";
import { recipeStyles } from "@/components/native/recipe-styles";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { isPreviewDeployment, siteConfig } from "@/lib/site-config";
import styles from "./guide.module.css";

const title = "Printable Storyboard Template";
const path = "/printable-storyboard-template/";
const canonical = `https://verticalstoryboardtemplate.com${path}`;

export const metadata: Metadata = {
  title: `${title} — Shoot by Location, Edit by Number`,
  description:
    "A printable storyboard template for six interleaved shots: cut the cards by location, film each place in one trip, and restore edit order 01-06 with two three-frame sheets.",
  alternates: { canonical },
  robots: isPreviewDeployment()
    ? { index: false, follow: false }
    : { index: true, follow: true },
};

type LocationName = "Kitchen" | "Courtyard gate";

type Shot = {
  id: string;
  location: LocationName;
  sheet: 1 | 2;
  action: string;
  note: string;
  cue: string;
};

const shots: Shot[] = [
  {
    id: "01",
    location: "Kitchen",
    sheet: 1,
    action: "The cook sets a lidded pot on the front burner, turns the flame to high, and leaves a wooden spoon on the counter to the right of the pot.",
    note: "Tape the pot on the lower-left third and the spoon on screen-right before you roll. No steam yet. After the take, write the clip name on this card: Shot 01 Kitchen.",
    cue: "Pot on, spoon screen-right, no steam",
  },
  {
    id: "02",
    location: "Courtyard gate",
    sheet: 1,
    action: "From the street side, the friend shakes the locked gate and holds a phone up between the bars.",
    note: "Lock the gate and place the lock on screen-left before the take. Keep the friend outside the bars. Shoot this before any unlock. After the take, write the clip name on this card: Shot 02 Courtyard gate.",
    cue: "Locked gate, friend outside, lock screen-left",
  },
  {
    id: "03",
    location: "Kitchen",
    sheet: 1,
    action: "Steam lifts the lid. The cook reads a buzzing phone, sets it face-down beside the spoon, and walks out. The flame stays high.",
    note: "Match the pot and spoon to Shot 01. The phone lands screen-right of the spoon. The cook exits screen-left. Do not lower the flame. After the take, write the clip name on this card: Shot 03 Kitchen.",
    cue: "Steam up, cook exits, flame stays high",
  },
  {
    id: "04",
    location: "Courtyard gate",
    sheet: 2,
    action: "The cook comes in from the courtyard side, turns the key, and the gate swings inward.",
    note: "Match the lock to the screen-left mark from Shot 02. The cook enters from screen-right, key in the same hand as in Shot 03. After the take, write the clip name on this card: Shot 04 Courtyard gate.",
    cue: "Cook unlocks from the courtyard side",
  },
  {
    id: "05",
    location: "Kitchen",
    sheet: 2,
    action: "Nobody is in the room. The pot boils over, water hits the burner, and the flame hisses. The spoon and phone have not moved.",
    note: "Clear people out before you roll. Match the pot, spoon, and phone to the end of Shot 03. Keep the flame high so the spill reads. After the take, write the clip name on this card: Shot 05 Kitchen.",
    cue: "Empty room, pot boils over",
  },
  {
    id: "06",
    location: "Courtyard gate",
    sheet: 2,
    action: "The friend steps through the open gate with a grocery bag. The cook turns back and has not seen the spill.",
    note: "The gate is open, the reverse of Shot 02. Keep the bag in the friend's street-side hand. The cook looks screen-right. After the take, write the clip name on this card: Shot 06 Courtyard gate.",
    cue: "Gate open, friend steps through",
  },
];

const places: LocationName[] = ["Kitchen", "Courtyard gate"];
const sheetNumbers = [1, 2] as const;

function placeSlug(location: LocationName): string {
  return location === "Kitchen" ? "kitchen" : "courtyard-gate";
}

function shotsOnSheet(sheet: 1 | 2): Shot[] {
  return shots.filter((shot) => shot.sheet === sheet);
}

function shotsAt(location: LocationName): Shot[] {
  return shots.filter((shot) => shot.location === location);
}

function ShotCard({ shot }: { shot: Shot }) {
  return (
    <article className={styles.card} id={`shot-${shot.id}`} data-shot={shot.id} data-location={shot.location}>
      <header className={styles.cardHead}>
        <p className={styles.shot}>Shot {shot.id}</p>
        <p className={styles.place}>Location: {shot.location}</p>
      </header>
      <div className={styles.field}>
        <p className={styles.label}>Action</p>
        <p className={styles.copy}>{shot.action}</p>
      </div>
      <div className={styles.field}>
        <p className={styles.label}>Note</p>
        <p className={styles.note}>{shot.note}</p>
      </div>
    </article>
  );
}

function OrderItem({ shot, order }: { shot: Shot; order: "shoot" | "edit" }) {
  return (
    <li className={styles.slip} data-order={order} data-shot={shot.id} data-location={shot.location}>
      <span className={styles.slipNum}>Shot {shot.id}</span>
      <span className={styles.slipPlace}>Location: {shot.location}</span>
      <span className={styles.slipCue}>{shot.cue}</span>
    </li>
  );
}

export default function PrintableStoryboardTemplatePage() {
  return (
    <html lang="en">
      <head>
        <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {(siteConfig.fontLinks ?? []).map((href) => <link key={href} rel="stylesheet" href={href} />)}
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;700&family=Figtree:wght@700;900&display=swap" />
        <style data-shipsite-sheet="recipe">{recipeStyles}</style>
        <style>{"@page{size:A4 portrait;margin:12mm}"}</style>
      </head>
      <body className={styles.page} data-composition="native-authored" data-printable-guide="">
        <SiteHeader config={siteConfig} currentPath={path} />
        <main id="main" className={styles.main} aria-labelledby="guide-title">
          <header className={styles.hero}>
            <h1 id="guide-title">{title}</h1>
            <p className={styles.hint}>Cut the six cards by location, then restore them by shot number.</p>
          </header>
          <article className={styles.example} id="example">
            <section className={styles.block} aria-labelledby="fill-cut">
              <h2 id="fill-cut">Six-shot example on two three-frame sheets</h2>
              <p>
                The cook lights a pot, then leaves it to unlock the courtyard gate for a friend. Because the flame stays high, the pot boils over while the cook is still at the gate. The friend steps through before either of them sees the spill. Story order has to intercut. The camera should not.
              </p>
              <p>
                Print two copies of the <a className={styles.toolLink} href="/3-frame-vertical-storyboard-template/">3-frame vertical storyboard template</a>. Write the shot number and the location on every cell before you sketch, and do not cut those words off. The first copy takes Shot 01, Shot 02, and Shot 03. The second copy takes Shot 04, Shot 05, and Shot 06. Cut on the dashed line so each cell becomes its own card. Stack the cards by location, film that place in one trip, and write the clip name on the card. To edit, sort the cards back into Shot 01 through Shot 06.
              </p>
            </section>
            <section className={styles.block} aria-labelledby="sheet-cards">
              <h2 id="sheet-cards">Copy one card onto each cell</h2>
              <p>
                Each card below is one cell. Keep the shot number, the location, the action, and the note together so the card still identifies itself after you cut it out. Use two copies of the <a className={styles.toolLink} href="/3-frame-vertical-storyboard-template/">3-frame vertical storyboard template</a>, one sheet for each row of three.
              </p>
              {sheetNumbers.map((sheet) => (
                <section className={styles.sheet} key={sheet} data-sheet={sheet} aria-labelledby={`sheet-${sheet}-title`}>
                  <div className={styles.sheetHead}>
                    <h3 id={`sheet-${sheet}-title`}>Sheet {sheet} of 2</h3>
                    <p className={styles.sheetNote}>
                      {sheet === 1
                        ? "First three-frame sheet. Copy Shot 01, Shot 02, and Shot 03, then cut the three cells apart."
                        : "Second three-frame sheet. Copy Shot 04, Shot 05, and Shot 06, then cut the three cells apart."}
                    </p>
                    <p className={styles.cutNote}>Dashed border = cut line. Leave the shot number and location on the card.</p>
                  </div>
                  <div className={styles.cards}>
                    {shotsOnSheet(sheet).map((shot) => <ShotCard key={shot.id} shot={shot} />)}
                  </div>
                </section>
              ))}
            </section>
            <section className={styles.block} aria-labelledby="shoot-order">
              <h2 id="shoot-order">Shooting order after the cut</h2>
              <p>
                Group the same six cards into two location stacks. Film one stack before you move the camera. Inside a stack, shoot the lower shot number first so the pot and the lock change in the right direction. After each take, write the clip name on that card.
              </p>
              <div className={styles.orders}>
                {places.map((location) => (
                  <section className={styles.group} key={location} data-location={location} aria-labelledby={`shoot-${placeSlug(location)}`}>
                    <h3 id={`shoot-${placeSlug(location)}`} className={styles.groupTitle}>{location}</h3>
                    <p className={styles.groupLead}>Film in this order.</p>
                    <ol className={styles.sequence} aria-label={`${location} shooting order`}>
                      {shotsAt(location).map((shot) => <OrderItem key={shot.id} shot={shot} order="shoot" />)}
                    </ol>
                  </section>
                ))}
              </div>
            </section>
            <section className={styles.block} aria-labelledby="edit-order">
              <h2 id="edit-order">Edit order restored by shot number</h2>
              <p>
                Sort those same six cards from Shot 01 to Shot 06. No shot is added, dropped, or repeated. The location on each card is the location from the example.
              </p>
              <ol className={styles.sequence} aria-label="Edit order from Shot 01 to Shot 06">
                {shots.map((shot) => <OrderItem key={shot.id} shot={shot} order="edit" />)}
              </ol>
            </section>
          </article>
        </main>
        <SiteFooter config={siteConfig} />
      </body>
    </html>
  );
}
