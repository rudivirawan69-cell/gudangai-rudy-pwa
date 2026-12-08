import React from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import RubeeVoiceAvatar from './RubeeVoiceAvatar';

describe('RubeeVoiceAvatar visual fallback', () => {
  afterEach(() => cleanup());

  it('keeps the SVG Rubee visible when WebGL is unavailable', async () => {
    render(<RubeeVoiceAvatar state="idle" />);
    const avatar = screen.getByLabelText('Rubee 69, status idle');
    expect(avatar).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('login-robot-fallback')).toBeInTheDocument());
    const stage = screen.getByRole('group', { name: 'Rubee 69, robot maskot GudangAI tiga dimensi' });
    expect(stage).toContainElement(screen.getByTestId('login-robot-fallback'));
    expect(screen.getByTestId('rubee-avatar-canvas-container')).toBeInTheDocument();
  });
});
