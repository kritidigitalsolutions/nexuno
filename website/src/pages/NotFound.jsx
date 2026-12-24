import { Link } from 'react-router';

export default function NotFound() {
  return <div className="band title not-found">
    <h1>We can't find that page</h1>
    <p>The link may be old or mistyped. Go to the <Link to="/">home page</Link> or <Link to="/contact">contact support</Link>.</p>
  </div>;
}
