import site from '../lib/site.js';

const rupees = amount => `₹${amount.toFixed(Number.isInteger(amount) ? 0 : 2)}`;
const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export default function PlanCard({ plan }) {
  const total = Math.round(plan.price * (100 + site.taxPercent)) / 100;
  return <article className="plan">
    <h3>{plan.name}</h3>
    <p>{plan.for}</p>
    <p className="price"><b>{rupees(plan.price)}</b> for 30 days</p>
    <p className="tax">{rupees(total)} with {site.taxPercent}% GST</p>
    <ul>
      <li>{plan.quality}</li>
      <li>{count(plan.screens, 'screen', 'screens')} at a time</li>
      <li>{count(plan.devices, 'registered device', 'registered devices')}</li>
      <li className={plan.downloads ? undefined : 'no'}>{plan.downloads ? 'Downloads' : 'No downloads'}</li>
      <li className={plan.kids ? undefined : 'no'}>{plan.kids ? 'Kids profiles' : 'No kids profiles'}</li>
    </ul>
  </article>;
}
