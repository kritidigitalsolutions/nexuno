import { Inline } from './RichText.jsx';

export default function FaqList({ items }) {
  return items.map(faq => <details key={faq.id} id={faq.id}>
    <summary>{faq.question}</summary>
    <p><Inline text={faq.answer} /></p>
  </details>);
}
