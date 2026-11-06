import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DataTable } from './DataTable';

interface Row { id: string; name: string; value: number }

const rows: Row[] = [{ id: 'a', name: 'Alpha', value: 3 }];

describe('DataTable', () => {
  it('renders an accessible table with a caption, scoped headers, and numeric alignment', () => {
    render(
      <DataTable
        caption="Test table"
        rows={rows}
        getRowKey={(row) => row.id}
        columns={[
          { key: 'name', header: 'Name', render: (row) => row.name },
          { key: 'value', header: 'Value', align: 'right', render: (row) => row.value },
        ]}
      />,
    );
    expect(screen.getByRole('table', { name: 'Test table' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Name' })).toHaveAttribute('scope', 'col');
    expect(screen.getByRole('cell', { name: '3' })).toHaveClass('text-right');
  });

  it('renders the empty message across all columns', () => {
    render(
      <DataTable
        caption="Empty"
        rows={[]}
        getRowKey={(row: Row) => row.id}
        emptyMessage="No players found"
        columns={[
          { key: 'name', header: 'Name', render: (row: Row) => row.name },
          { key: 'value', header: 'Value', render: (row: Row) => row.value },
        ]}
      />,
    );
    expect(screen.getByText('No players found')).toHaveAttribute('colspan', '2');
  });
});
