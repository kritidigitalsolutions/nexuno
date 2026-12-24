import { useRef } from 'react';
import { Link } from 'react-router';
import FaqList from '../components/FaqList.jsx';
import HeroArt from '../components/HeroArt.jsx';
import PlanCard from '../components/PlanCard.jsx';
import Showcase from '../components/Showcase.jsx';
import { faqs, links, plans, storeLinks } from '../lib/site.js';
import { limbs } from '../lib/mark.js';
import useScrollEffects from '../lib/useScrollEffects.js';
import languageScreen from '../assets/app-language.webp';
import parentalScreen from '../assets/app-parental.webp';
import playbackScreen from '../assets/app-playback.webp';

const kinds = [
  ['Movies', 'Feature films and short films'],
  ['Web series', 'Stories told in episodes and seasons'],
  ['Originals', 'Titles made for Nexuno'],
  ['Comedy', 'Films and series to laugh with'],
];
const screens = [
  { image: parentalScreen, alt: 'Parental Controls screen with an age rating limit and a 4-digit PIN', title: 'Set limits for children', text: 'Choose the highest age rating allowed, and ask for a PIN before mature titles.' },
  { image: languageScreen, alt: 'Language Preferences screen with Hindi, English, Tamil, Telugu, Bengali, Marathi and Kannada', title: 'Pick your language', text: 'Choose the app language and the languages you like to watch in.' },
  { image: playbackScreen, alt: 'Playback Preferences screen with video quality, autoplay and Data Saver', title: 'Save mobile data', text: 'Set the video quality, or turn on Data Saver when you are away from Wi-Fi.' },
];
const commonFaqs = ['w3', 'w5', 'w7', 'w9'].map(id => faqs.find(faq => faq.id === id)).filter(Boolean);

export default function Home() {
  const hasStores = storeLinks.length > 0;
  const page = useRef(null);
  useScrollEffects(page);
  return <div ref={page}>
    <section className="hero band" data-scene="top">
      <div className="hero-copy">
        <h1>Your entertainment world</h1>
        <p>Movies, web series and originals in one app. Pay for 30 days at a time, with no automatic renewal.</p>
        <div className="actions">
          {storeLinks.map(([key, label]) => <a key={key} className="button" href={links[key]}>{label}</a>)}
          <Link className={hasStores ? 'button quiet' : 'button'} to="/#plans">See plans</Link>
          {!hasStores && <Link className="button quiet" to="/faqs">Read the FAQs</Link>}
        </div>
      </div>
      <HeroArt />
    </section>

    <Showcase />

    <section className="kinds" aria-label="What you can watch">
      {kinds.map(([title, text]) => <div key={title}><div data-reveal=""><h2>{title}</h2><p>{text}</p></div></div>)}
    </section>

    <section className="band screens" data-scene="">
      <svg className="backdrop" viewBox="380 540 1070 870" aria-hidden="true"><path d={limbs.a} /><path d={limbs.b} /><path d={limbs.c} /><path d={limbs.d} /></svg>
      <h2 data-reveal="">Set it up the way your home watches</h2>
      <div>
        {screens.map(({ image, alt, title, text }) => <figure key={title} data-reveal="">
          <img src={image} alt={alt} width="402" height="688" loading="lazy" />
          <figcaption><strong>{title}</strong>{text}</figcaption>
        </figure>)}
      </div>
    </section>

    <section className="band plans" id="plans">
      <h2 data-reveal="">Three plans, 30 days each</h2>
      <p className="lead" data-reveal="">When the 30 days end, the plan stops. You are charged again only if you buy again.</p>
      <div data-reveal="">{plans.map(plan => <PlanCard key={plan.name} plan={plan} />)}</div>
      <p className="note">Video quality also depends on the title, your device and your internet speed.</p>
    </section>

    <section className="band home-faqs">
      <h2 data-reveal="">Common questions</h2>
      <div data-reveal=""><FaqList items={commonFaqs} /><p><Link to="/faqs">See all FAQs</Link></p></div>
    </section>
  </div>;
}
