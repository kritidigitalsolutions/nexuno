export default function FaqList({ items }) {
  return items.map(faq => <details key={faq.id} id={faq.id}>
    <summary>{faq.question}</summary>
    <p>{faq.answer}</p>
  </details>);
}
