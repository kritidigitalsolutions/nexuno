import { isDemo } from 'shared/api/client';
import { useEffect, useState } from 'react';
import { Header, StatBar, RecordForm, PanelHead, RecordTable, stateColumn, Field, counts } from '../components/AdminUi';
import { money, dateLabel } from 'shared/lib/formatters';

export default function Payments({ data, commit }) {
  const [gateway, setGateway] = useState(data.gateway);
  const [filter, setFilter] = useState('All');
  const [setup, setSetup] = useState('');
  const [error, setError] = useState('');
  useEffect(() => { setGateway(data.gateway); }, [data.gateway]);
  const fields = [
    ['provider', 'Payment provider', ['Razorpay', 'Cashfree', 'Stripe', 'PayU', 'Other'], true],
    ['merchant', 'Public merchant reference', 'text', false, { placeholder: 'Public ID or internal label' }],
    ['webhook', 'Backend webhook endpoint', 'url', false, { placeholder: 'https://api.example.com/webhooks/payments' }],
    ['upi', 'UPI', 'checkbox'], ['cards', 'Credit / debit card', 'checkbox'], ['netBanking', 'Net banking', 'checkbox'],
  ];
  const rows = data.transactions.filter(transaction => filter === 'All' || transaction.state === filter);
  const total = data.transactions.filter(item => item.state === 'Paid').reduce((sum, item) => sum + item.amount, 0);
  function validate(values, requireEndpoint = false) {
    if (!values.upi && !values.cards && !values.netBanking) return 'Enable at least one payment method.';
    if (!values.webhook && requireEndpoint) return 'Enter the HTTPS endpoint to check your setup.';
    if (values.webhook) {
      try {
        const url = new URL(values.webhook);
        if (url.protocol !== 'https:' || url.username || url.password) return 'Use an HTTPS webhook URL without embedded credentials.';
      } catch { return 'Enter a valid HTTPS webhook URL.'; }
    }
    return '';
  }
  async function save(values) {
    const issue = validate(values);
    setError(issue);
    setSetup('');
    if (!issue) await commit('gateway', values, 'Payment setup saved.');
  }
  function check() {
    const issue = validate(gateway, true);
    setError(issue);
    setSetup(issue ? '' : 'The configuration fields pass local validation. A provider connection has not been tested.');
  }
  return <>
    <Header title="Payment Gateway" description={isDemo ? 'Configure the demo checkout methods and review sample billing activity.' : 'Configure checkout methods and review billing activity.'} />
    <StatBar items={ [[isDemo ? 'Sample paid amount' : 'Paid amount', money.format(total)], ['Paid transactions', counts(data.transactions, 'Paid')], ['Failed transactions', counts(data.transactions, 'Failed')]] } />
    {error && <p className="editor-feedback" role="alert">{error}</p>}
    {setup && <p className="op-info" role="status">{setup}</p>}
    <div className="op-split">
      <RecordForm title="Gateway configuration" fields={fields} values={gateway}
        onChange={(key, value) => { setGateway(old => ({ ...old, [key]: value })); setSetup(''); setError(''); }}
        onSubmit={save} submitText="Save configuration">
        <div className="op-wide"><button type="button" className="button secondary" onClick={check}>Check setup fields</button></div>
      </RecordForm>
      <section className="panel op-section op-app-preview">
        <PanelHead title="App checkout preview" description={`Provider selected · ${gateway.provider}`} />
        <div className="op-checkout">
          {gateway.upi && <span>UPI Payment</span>}{gateway.cards && <span>Credit / Debit Card</span>}{gateway.netBanking && <span>Net Banking</span>}
          {!gateway.upi && !gateway.cards && !gateway.netBanking && <span>No methods selected</span>}
        </div>
        {isDemo && <p className="op-note">Configuration and transaction history use demo data. Provider credentials, webhook verification, and live charges require a backend.</p>}
      </section>
    </div>
    <RecordTable title="Billing & transactions" rows={rows} columns={[
      ['Transaction', row => <strong>{row.id}</strong>], ['Plan', row => row.plan], ['Amount', row => money.format(row.amount)],
      ['Payment method', row => row.method], stateColumn, ['Date', row => dateLabel(row.date)],
    ]} filters={<Field label="Transaction status" type={['All', 'Paid', 'Failed']} value={filter} onChange={setFilter} />} />
  </>;
}
