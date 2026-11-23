import { fireEvent, render, screen } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { BackButton } from './BackButton';

function OriginPage() {
  const location = useLocation();
  return (
    <div>
      <h1>Origin</h1>
      <span data-testid="origin-search">{location.search}</span>
      <Link to="/detail">Go to detail</Link>
    </div>
  );
}

function DetailPage() {
  return (
    <div>
      <h1>Detail</h1>
      <BackButton fallbackTo="/fallback" fallbackLabel="Back to list" />
    </div>
  );
}

describe('BackButton', () => {
  it('renders a fallback link when opened directly without in-app history', () => {
    render(
      <MemoryRouter initialEntries={['/detail']}>
        <Routes>
          <Route path="/detail" element={<DetailPage />} />
          <Route path="/fallback" element={<h1>Fallback</h1>} />
        </Routes>
      </MemoryRouter>,
    );

    const link = screen.getByRole('link', { name: 'Back to list' });
    expect(link).toHaveAttribute('href', '/fallback');
  });

  it('navigates back to the previous in-app route with its query string intact', () => {
    render(
      <MemoryRouter initialEntries={['/origin?tab=fixtures']}>
        <Routes>
          <Route path="/origin" element={<OriginPage />} />
          <Route path="/detail" element={<DetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('link', { name: 'Go to detail' }));
    expect(screen.getByRole('heading', { name: 'Detail' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('heading', { name: 'Origin' })).toBeInTheDocument();
    expect(screen.getByTestId('origin-search')).toHaveTextContent('?tab=fixtures');
  });
});
