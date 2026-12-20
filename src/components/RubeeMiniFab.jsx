import React from 'react';
import { Bot } from 'lucide-react';
import { FloatingBouncyButton } from './TriangleStatusStage';
import './RubeeMiniFab.css';

export default function RubeeMiniFab({ onClick, label = 'Buka Rubee Voice AI' }) {
  return (
    <FloatingBouncyButton
      id="rubee-mini-fab"
      className="rubee-mini-fab gp-floating-bot"
      initialRight={16}
      initialBottom={142}
      onClick={onClick}
      ariaLabel={label}
    >
      <Bot size={25} aria-hidden="true" />
    </FloatingBouncyButton>
  );
}
