import { useState } from 'react';
import { Link } from 'react-router';
import Detail from '../components/Detail.jsx';
import site, { company } from '../lib/site.js';

const issueTypes = ['Playback Problem', 'Subscription & Payments', 'Account & Login', 'Other'];
// The production build sets the address (compose.yaml); content/site.json is the fallback.
const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL || site.apiBaseUrl).replace(/\/+$/, '');

const departments = [
  { id: 'business-and-partnerships', title: 'Business and partnerships', text: 'For business collaborations, content licensing, distribution partnerships, production opportunities and strategic alliances.', email: 'partnershipsEmail' },
  { id: 'content-and-copyright', title: 'Content and copyright', text: 'For copyright concerns, intellectual property claims, licensing enquiries or content-related complaints.', email: 'copyrightEmail', link: ['/copyright', 'What to include in a complaint'] },
  { id: 'grievance-redressal', title: 'Grievance redressal', text: 'For formal complaints and unresolved concerns.', email: 'grievanceEmail', link: ['/legal#grievance-officer', 'Grievance Officer and timelines'] },
];

/** Saves the request in Help & Support when the API address is set, else opens the visitor's email app. */
function SupportForm() {
  const [status, setStatus] = useState('');
  const [sending, setSending] = useState(false);

  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const { name, email, type, subject, message } = Object.fromEntries(new FormData(form));
    const body = `Name: ${name.trim()}\n\n${message.trim()}`;
    if (!apiBaseUrl) {
      window.location.href = `mailto:${company.email}?subject=${encodeURIComponent(`[${type}] ${subject}`)}&body=${encodeURIComponent(body)}`;
      setStatus(`Your email app should open with this message. If it does not, write to ${company.email}.`);
      return;
    }
    setSending(true);
    setStatus('Sending your message…');
    try {
      const response = await fetch(`${apiBaseUrl}/app/help-support`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subject, email, type, message: body }),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      form.reset();
      setStatus('We have your message. We will reply by email.');
    } catch {
      setStatus(`Your message was not sent. Try again, or write to ${company.email}.`);
    } finally {
      setSending(false);
    }
  }

  return <form onSubmit={submit}>
    <label htmlFor="name">Your name</label>
    <input id="name" name="name" autoComplete="name" maxLength={80} required />
    <label htmlFor="email">Email address</label>
    <input id="email" name="email" type="email" autoComplete="email" maxLength={200} required />
    <label htmlFor="type">What is it about?</label>
    <select id="type" name="type">{issueTypes.map(type => <option key={type}>{type}</option>)}</select>
    <label htmlFor="subject">Subject</label>
    <input id="subject" name="subject" maxLength={160} required />
    <label htmlFor="message">Describe the problem</label>
    <textarea id="message" name="message" rows={6} maxLength={4800} aria-describedby="safe" required />
    <p id="safe" className="note">Never send your password, card number, PIN or OTP.</p>
    <button className="button" type="submit" disabled={sending}>{apiBaseUrl ? 'Send message' : 'Write email'}</button>
    <p role="status" className="status">{status}</p>
  </form>;
}

export default function Contact() {
  return <>
    <div className="band title">
      <h1>Contact and support</h1>
      <p>We are here to help. At NEXUNO, customer satisfaction is important to us. Whether you need assistance with your account, subscription, payment, streaming experience or any other service, our support team is here to assist you. Many questions are already answered in the <Link to="/faqs">FAQs</Link>.</p>
    </div>
    <div className="band contact">
      <SupportForm />
      <aside>
        <h2 id="customer-support">Customer support</h2>
        <dl>
          {[['Email', 'email'], ['Website', 'website'], ['Phone', 'phone'], ['Support hours', 'supportHours'], ['Address', 'address']]
            .map(([label, name]) => <div key={name}><dt>{label}</dt><dd><Detail name={name} /></dd></div>)}
        </dl>
        <h2>What information should you provide?</h2>
        <p>To help us resolve your concern efficiently, please include:</p>
        <ul>
          <li>Your registered name.</li>
          <li>Registered mobile number or email address.</li>
          <li>Subscription or transaction reference, if applicable.</li>
          <li>A detailed description of the issue.</li>
          <li>Relevant screenshots or supporting information, where appropriate.</li>
        </ul>
        <p>We aim to acknowledge and address customer complaints within the applicable timelines.</p>
      </aside>
    </div>
    <div className="band departments">
      {departments.map(({ id, title, text, email, link }) => <section key={id} id={id}>
        <h2>{title}</h2>
        <p>{text}</p>
        <p><Detail name={email} /></p>
        {link && <p><Link to={link[0]}>{link[1]}</Link></p>}
      </section>)}
      <p className="sign-off"><strong>NEXUNO Customer Support Team</strong> Your experience matters to us.</p>
    </div>
  </>;
}
