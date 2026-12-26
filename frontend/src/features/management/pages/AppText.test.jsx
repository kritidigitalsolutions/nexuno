import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { backendForEachTest, openPanel } from 'testing/studioBackend';

// The website's own text, kept short.
jest.mock('../data/siteContent.json', () => ({
  company: { name: 'Nexuno Studio', phone: '+91 90000 00000', address: '' },
  pages: [
    { id: 'about', name: 'About', body: 'About us.' }, { id: 'terms', name: 'Terms', body: 'Terms.' },
    { id: 'privacy', name: 'Privacy', body: 'Privacy.' }, { id: 'cookies', name: 'Cookie Policy', body: 'Cookies.' },
  ],
  faqs: [{ name: 'How do I pay?', answer: 'By card.', type: 'Billing' }, { name: 'Can I download?', answer: 'Yes.', type: 'Something else' }],
}));

const backend = backendForEachTest();
const button = name => screen.getByRole('button', { name });
const inDialog = name => within(screen.getByRole('dialog', { name }));
const row = name => screen.getByRole('row', { name });

test('a policy needs text before it can be published', async () => {
  await openPanel('/legal-policies');
  expect(await screen.findByRole('row', { name: /Privacy Policy/ })).toBeInTheDocument();
  expect(screen.queryByRole('row', { name: /About Nexuno/ })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Delete Terms & Conditions' })).not.toBeInTheDocument();

  fireEvent.click(button('Edit Privacy Policy'));
  const form = inDialog('Edit page');
  fireEvent.change(form.getByRole('combobox', { name: 'Visibility' }), { target: { value: 'Published' } });
  fireEvent.click(form.getByRole('button', { name: 'Save page' }));
  expect(await form.findByRole('alert')).toHaveTextContent('Add the text before publishing.');
  fireEvent.change(form.getByRole('textbox', { name: /^Page text/ }), { target: { value: 'We keep your data safe.' } });
  fireEvent.click(form.getByRole('button', { name: 'Save page' }));
  expect(await screen.findByText('Page saved.')).toBeInTheDocument();
  expect(row(/Privacy Policy/)).toHaveTextContent('Published');

  fireEvent.click(button('View Privacy Policy'));
  expect(screen.getByRole('dialog', { name: 'Privacy Policy' })).toHaveTextContent('We keep your data safe.');
});

test('edits the sections of Terms & Conditions', async () => {
  await openPanel('/legal-policies');
  fireEvent.click(await screen.findByRole('button', { name: 'Edit Terms & Conditions' }));
  const form = inDialog('Edit page');
  fireEvent.click(form.getByRole('button', { name: 'Add section' }));
  const second = within(form.getByRole('group', { name: 'Section 2' }));
  fireEvent.change(second.getByLabelText('Heading'), { target: { value: 'Payments' } });
  fireEvent.change(second.getByLabelText('Text'), { target: { value: 'Plans renew by hand.' } });
  fireEvent.click(form.getByRole('button', { name: 'Move section 2 up' }));
  fireEvent.click(form.getByRole('button', { name: 'Save page' }));
  expect(await screen.findByText('Page saved.')).toBeInTheDocument();
  expect(backend.call('PATCH', '/admin/pages/terms').body.items.map(item => item.title)).toEqual(['Payments', 'Use']);
});

test('takes over missing pages of the website as drafts, and hides and deletes pages', async () => {
  await openPanel('/legal-policies');
  await screen.findByRole('row', { name: /Privacy Policy/ });
  fireEvent.click(button('Add website pages'));
  expect(await screen.findByText('1 page added as drafts. Check and publish them.')).toBeInTheDocument();
  expect(row(/Cookie Policy/)).toHaveTextContent('Draft');
  expect(backend.calls.filter(call => call.method === 'POST' && call.path === '/admin/pages').map(call => call.body)).toEqual([
    { slug: 'cookies', name: 'Cookie Policy', body: 'Cookies.', group: 'legal', state: 'Draft', order: 3 },
  ]);
  fireEvent.click(screen.getByRole('switch', { name: 'Show Cookie Policy in the app' }));
  expect(await screen.findByText('Cookie Policy is shown in the app.')).toBeInTheDocument();
  fireEvent.click(button('Delete Cookie Policy'));
  fireEvent.click(inDialog('Delete this page?').getByRole('button', { name: 'Delete page' }));
  await waitFor(() => expect(screen.queryByRole('row', { name: /Cookie Policy/ })).not.toBeInTheDocument());
});

test('saves the company profile, also from the website', async () => {
  await openPanel('/company-info');
  fireEvent.click(await screen.findByRole('button', { name: "Use the website's details" }));
  await waitFor(() => expect(screen.getByRole('textbox', { name: 'Display name' })).toHaveValue('Nexuno Studio'));
  expect(screen.getByRole('textbox', { name: 'Legal company name' })).toHaveValue('Nexuno Pvt Ltd');
  expect(backend.call('PUT', '/admin/company')).toBeUndefined();
  fireEvent.click(button('Save profile'));
  expect(await screen.findByText('Company profile saved.')).toBeInTheDocument();
  expect(backend.data.company).toMatchObject({ name: 'Nexuno Studio', phone: '+91 90000 00000', email: 'help@nexuno.test' });
  fireEvent.click(button('App pages'));
  expect(await screen.findByRole('row', { name: /About Nexuno.*Published/ })).toBeInTheDocument();
});

test('replies to a support request by email, or keeps the form open with the reason', async () => {
  await openPanel('/help-support');
  fireEvent.click(await screen.findByRole('button', { name: 'Reply to Video stops' }));
  const form = inDialog('Reply to request');
  fireEvent.change(form.getByRole('textbox', { name: 'Reply' }), { target: { value: 'Please update the app.' } });
  backend.on('PATCH /admin/support-tickets/s1', () => { throw Object.assign(new Error('The email could not be sent.'), { status: 502 }); });
  fireEvent.click(form.getByRole('button', { name: 'Send reply' }));
  expect(await form.findByRole('alert')).toHaveTextContent('The email could not be sent.');
  backend.on('PATCH /admin/support-tickets/s1', null);
  fireEvent.click(form.getByRole('button', { name: 'Send reply' }));
  expect(await screen.findByText('Reply sent to asha@viewer.test.')).toBeInTheDocument();
  expect(backend.call('PATCH', '/admin/support-tickets/s1').body).toEqual({ reply: 'Please update the app.', state: 'In progress', sendReply: true });
  fireEvent.click(button('View Video stops'));
  expect(screen.getByRole('dialog', { name: 'Video stops' })).toHaveTextContent('Please update the app.');
});

test('hides an FAQ and takes over missing ones of the website', async () => {
  await openPanel('/help-support');
  fireEvent.click(button('FAQs'));
  expect(await screen.findByRole('row', { name: /How do I pay\?.*Published/ })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('switch', { name: 'Show “How do I pay?” in the app' }));
  expect(await screen.findByText('The question is hidden from the app.')).toBeInTheDocument();
  fireEvent.click(button('Add website FAQs'));
  expect(await screen.findByText('1 question added as drafts. Check and publish them.')).toBeInTheDocument();
  expect(backend.call('POST', '/admin/faqs').body).toEqual({ name: 'Can I download?', answer: 'Yes.', type: 'Other', state: 'Draft', order: 2 });
});

test('saves what new viewers start with', async () => {
  await openPanel('/settings');
  fireEvent.click(await screen.findByRole('checkbox', { name: 'Autoplay next episode' }));
  fireEvent.click(button('Appearance & controls'));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Tamil' }));
  fireEvent.click(button('Save settings'));
  expect(await screen.findByText('Settings saved.')).toBeInTheDocument();
  expect(backend.data.settings.playback).toMatchObject({ videoQuality: 'Auto', autoplayNextEpisode: false });
  expect(backend.data.settings.language.contentLanguages).toEqual(['Hindi', 'Tamil']);
});

test('adds an ad unit and turns it on', async () => {
  await openPanel('/google-admob');
  fireEvent.click(await screen.findByRole('button', { name: 'Add ad unit' }));
  const form = inDialog('Add ad unit');
  fireEvent.change(form.getByRole('textbox', { name: 'Name' }), { target: { value: 'Home banner' } });
  fireEvent.change(form.getByRole('textbox', { name: /^Ad unit ID/ }), { target: { value: 'ca-app-pub-1/2' } });
  fireEvent.click(form.getByRole('button', { name: 'Add ad unit' }));
  expect(await screen.findByText('Ad unit added.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('switch', { name: 'Turn on Home banner' }));
  expect(await screen.findByText('Home banner is on.')).toBeInTheDocument();
  expect(row(/Home banner/)).toHaveTextContent('ca-app-pub-1/2');
});
