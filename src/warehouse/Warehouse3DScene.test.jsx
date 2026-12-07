import React from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../three/loadThree.js', () => ({
  loadThree: vi.fn(() => Promise.reject(new Error('Three.js unavailable'))),
}));

import Warehouse3DScene from './Warehouse3DScene';

afterEach(() => cleanup());

describe('Warehouse3DScene fallback', () => {
  it('shows a useful accessible fallback when the ESM renderer cannot load', async () => {
    render(<Warehouse3DScene type="back" />);
    await waitFor(() => {
      expect(screen.getByTestId('warehouse-3d-fallback')).toBeInTheDocument();
    });
    expect(screen.getByText(/ilustrasi cold storage/i)).toBeInTheDocument();
  });
});
