import { Link } from 'react-router';
import FaqList from '../components/FaqList.jsx';
import { faqs } from '../lib/site.js';

const topicNames = {
  Other: 'About NEXUNO', 'Playback Problem': 'Watching and downloads',
  'Account & Login': 'Account and login', 'Subscription & Payments': 'Plans and payments',
};
const topics = [...new Set(faqs.map(faq => faq.type))];

export default function Faqs() {
  return <>
    <div className="band title">
      <h1>Frequently asked questions</h1>
      <p>Can't find your answer? <Link to="/contact">Contact support</Link>.</p>
    </div>
    <div className="band faqs">
      {topics.map(topic => <section key={topic}>
        <h2>{topicNames[topic] ?? topic}</h2>
        <div><FaqList items={faqs.filter(faq => faq.type === topic)} /></div>
      </section>)}
    </div>
  </>;
}
