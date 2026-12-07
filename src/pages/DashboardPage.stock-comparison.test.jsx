import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StockComparison } from './DashboardPage';

describe('Dashboard StockComparison', () => {
  it('calculates percentages correctly when API quantities arrive as numeric strings', () => {
    render(<StockComparison cv={{ unit: '100' }} pt={{ unit: '50' }} />);
    expect(screen.getByText('67%')).toBeInTheDocument();
    expect(screen.getByText('33%')).toBeInTheDocument();
  });

  it('keeps CV and PT comparison cards balanced and formats large quantities', () => {
    const { container } = render(<StockComparison cv={{ unit: 1234567890 }} pt={{ unit: 987654321 }} />);
    expect(screen.getByText('Perbandingan Stok')).toBeInTheDocument();
    expect(screen.getByText('1.234.567.890 unit')).toBeInTheDocument();
    expect(screen.getByText('987.654.321 unit')).toBeInTheDocument();
    const grid = container.querySelector('.dashboard-stock-comparison-grid');
    expect(grid).toBeInTheDocument();
    expect(grid.children).toHaveLength(2);
    expect(grid.children[0]).toHaveClass('dashboard-stock-entity');
    expect(grid.children[1]).toHaveClass('dashboard-stock-entity');
  });
});
