import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Modal } from './Modal';

describe('Modal', () => {
  it('is a labelled dialog and closes on Escape', () => {
    const onClose = vi.fn();
    render(
      <Modal open title="Confirm import" onClose={onClose}>
        <button type="button">Confirm</button>
      </Modal>,
    );
    expect(screen.getByRole('dialog', { name: 'Confirm import' })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });
});
