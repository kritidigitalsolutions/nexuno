import { limbs } from '../lib/mark.js';
import { heroPosters } from '../lib/titles.js';

/**
 * Which poster fills each stroke of the X, and where it sits. x, y and width are in the drawing's units
 * (the viewBox below), chosen so that the face is inside the stroke.
 */
const windows = [
  { limb: 'b', poster: 'joker', x: 185, y: 787, width: 1260, tint: '#ff8a1e' },
  { limb: 'a', poster: 'pathaan', x: 213, y: 442, width: 957, tint: '#27c4ee' },
  { limb: 'c', poster: 'uri', x: 565, y: 303, width: 1155, tint: '#36a9ee' },
  { limb: 'd', poster: 'kabir', x: 888, y: 875, width: 547, tint: '#8a55e0' },
];
/** The light edge along the top of each stroke. */
const edges = {
  a: 'M396 570H640Q735 570 800 628L1000 833Q1060 895 1060 975',
  b: 'M402 1386L778 986',
  c: 'M1088 672Q1127 631 1190 631H1424',
  d: 'M1113 1006L1425 1331',
};
const COPIES = [0, 1, 2, 3]; // enough to fill the widest screen; the animation moves by one copy

/** The X with a movie poster in each stroke. Movie cards travel from the right and disappear behind it. */
export default function HeroArt() {
  return <div className="hero-stage">
    <div className="passing" aria-hidden="true">
      <div className="passing-track">
        {COPIES.flatMap(copy => heroPosters.map(({ id, card }) => <img key={`${copy}-${id}`} src={card} alt="" width="400" height="600" draggable="false" />))}
      </div>
    </div>
    <svg className="x-art" viewBox="380 540 1070 870" role="img" aria-label={`The NEXUNO X, with posters of ${heroPosters.map(({ name }) => name).join(', ')} inside its strokes`}>
      <defs>
        {windows.map(({ limb, tint }) => <linearGradient key={limb} id={`hs-${limb}`} x1="0" y1={limb === 'b' || limb === 'd' ? 1 : 0} x2="0" y2={limb === 'b' || limb === 'd' ? 0 : 1}>
          <stop offset="0" stopColor={tint} stopOpacity=".75" /><stop offset=".55" stopColor={tint} stopOpacity="0" />
        </linearGradient>)}
        {Object.entries(limbs).map(([name, d]) => <clipPath key={name} id={`hc-${name}`}><path d={d} /></clipPath>)}
      </defs>
      {windows.map(({ limb, poster, x, y, width }) => <g key={limb} className={`limb limb-${limb}`}>
        <g clipPath={`url(#hc-${limb})`}>
          <path fill="#111b38" d={limbs[limb]} />
          <image className="limb-poster" href={heroPosters.find(({ id }) => id === poster).art} x={x} y={y} width={width} height={width * 1.05} />
          <path fill={`url(#hs-${limb})`} d={limbs[limb]} />
        </g>
        <path d={edges[limb]} fill="none" stroke="#fff" strokeOpacity=".6" strokeWidth="5" strokeLinecap="round" />
      </g>)}
    </svg>
  </div>;
}
