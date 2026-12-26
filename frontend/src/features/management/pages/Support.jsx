import { useState } from 'react';
import { Header, Segments } from '../components/AdminUi';
import Faqs from './Faqs';
import SupportRequests from './SupportRequests';

const sections = { 'Support requests': SupportRequests, 'FAQs': Faqs };

export default function Support({ run }) {
  const [section, setSection] = useState('Support requests');
  const Section = sections[section];
  return <Section run={run} heading={props => <>
    <Header title="Help & Support" description="Requests from viewers and the website, and the answers shown in the app." {...props} />
    <Segments label="Support sections" options={Object.keys(sections)} value={section} onChange={setSection} />
  </>} />;
}
