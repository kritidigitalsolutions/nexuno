import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { backendForEachTest, openPanel, refusal } from 'testing/studioBackend';

const backend = backendForEachTest();
const button = name => screen.getByRole('button', { name });

test('creates a plan and explains incompatible limits', async () => {
  await openPanel('/subscriptions');
  fireEvent.click(await screen.findByRole('button', { name: 'Add plan' }));
  const editor = within(screen.getByRole('dialog', { name: 'Create subscription plan' }));
  const scrollArea = editor.getByRole('region', { name: 'Plan form fields' });
  expect(scrollArea).toHaveAttribute('tabindex', '0');
  expect(scrollArea).not.toContainElement(editor.getByRole('button', { name: 'Create plan' }));
  fireEvent.click(editor.getByRole('button', { name: '4K streaming' }));
  expect(editor.getByRole('combobox', { name: 'Max streaming quality' })).toHaveValue('4K');
  fireEvent.click(editor.getByRole('checkbox', { name: 'Mark as recommended plan' }));
  const type = (role, name, value) => fireEvent.change(editor.getByRole(role, { name }), { target: { value } });
  type('textbox', 'Plan name', 'Annual plan');
  type('textbox', 'App description', 'A yearly option.');
  type('textbox', 'Feature list', 'Ad-free\n\n Early access ');
  type('spinbutton', 'Price in INR', '599');
  type('combobox', 'Billing interval', 'Yearly');
  expect(editor.getByLabelText('Plan price preview')).toHaveTextContent(/599.* \/ year/);
  type('spinbutton', 'Simultaneous screens', '2');
  fireEvent.click(editor.getByRole('button', { name: 'Create plan' }));
  expect(await editor.findByRole('alert')).toHaveTextContent('Registered devices must be at least');
  type('spinbutton', 'Registered devices', '3');
  backend.on('POST /admin/plans', body => {
    const plan = { id: 'p2', durationDays: 365, activeSubscribers: 0, totalSubscribers: 0, ...body };
    backend.data.plans.push(plan);
    return plan;
  });
  fireEvent.click(editor.getByRole('button', { name: 'Create plan' }));
  const card = await screen.findByRole('article', { name: 'Annual plan' });
  expect(card).toHaveTextContent('3 registered devices');
  expect(card).toHaveTextContent('Recommended');
  expect(backend.call('POST', '/admin/plans').body).toMatchObject({ amount: 599, screens: 2, devices: 3, maxProfiles: null, features: ['Ad-free', 'Early access'], recommended: true });
});

test('views and disables a plan, and keeps one that has subscribers', async () => {
  await openPanel('/subscriptions');
  const card = within(await screen.findByRole('article', { name: 'Basic' }));
  fireEvent.click(button('View Basic'));
  const details = screen.getByRole('dialog', { name: 'Plan details' });
  expect(details).toHaveTextContent('Active subscribers2');
  expect(details).toHaveTextContent('✓ Ad-free');
  fireEvent.click(within(details).getByRole('button', { name: 'Close' }));

  fireEvent.click(card.getByRole('switch', { name: 'Sell Basic in the app' }));
  expect(await screen.findByText('Basic is disabled. Its subscribers keep it until it ends.')).toBeInTheDocument();
  expect(backend.call('PATCH', '/admin/plans/p1').body).toEqual({ state: 'Archived' });
  await waitFor(() => expect(card.getByRole('switch', { name: 'Sell Basic in the app' })).toHaveAttribute('aria-checked', 'false'));

  backend.on('DELETE /admin/plans/p1', () => { throw refusal(409, 'Viewers are on this plan.', 'PLAN_IN_USE'); });
  fireEvent.click(button('Delete Basic'));
  const dialog = within(screen.getByRole('dialog', { name: 'Delete this plan?' }));
  fireEvent.click(dialog.getByRole('button', { name: 'Delete plan' }));
  expect(await dialog.findByRole('alert')).toHaveTextContent('Viewers are on this plan.');
  expect(screen.getByRole('article', { name: 'Basic' })).toBeInTheDocument();
});
