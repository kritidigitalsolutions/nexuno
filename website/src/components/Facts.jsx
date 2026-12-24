/** Type, genre, language, length and age rating of a title. */
export default function Facts({ title }) {
  return <ul className="facts">{title.facts.map(fact => <li key={fact}>{fact}</li>)}<li className="age">{title.rating}</li></ul>;
}
