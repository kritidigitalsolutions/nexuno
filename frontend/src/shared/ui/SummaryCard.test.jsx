import { fireEvent, render, screen, within } from '@testing-library/react';
import { SummaryCard, SummaryGrid } from './SummaryCard';

test('shows a read-only metric without making it a button', () => {
  render(<SummaryGrid label="Totals"><SummaryCard label="Watch hours" value="428K" detail="Last 30 days" icon="clock" /></SummaryGrid>);
  const card = within(screen.getByRole('group', { name: 'Totals' })).getByRole('article');
  expect(within(card).getByText('428K')).toBeInTheDocument();
  expect(within(card).getByText('Last 30 days')).toBeInTheDocument();
  expect(within(card).queryByRole('button')).not.toBeInTheDocument();
});

test('keeps filter cards selectable and named', () => {
  const onClick = jest.fn();
  render(<SummaryCard label="Drafts" value={1} pressed={false} onClick={onClick} accessibleLabel="Drafts: 1 title" />);
  const card = screen.getByRole('button', { name: 'Drafts: 1 title' });
  expect(card).toHaveAttribute('aria-pressed', 'false');
  fireEvent.click(card);
  expect(onClick).toHaveBeenCalledTimes(1);
});
