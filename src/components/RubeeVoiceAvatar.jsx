import React from 'react';
import LoginRobot3D from '../pages/login/LoginRobot3D';
import './RubeeVoiceAvatar.css';

export default function RubeeVoiceAvatar({ state = 'idle', speechAmplitude = 0 }) {
  const speaking = state === 'speaking';
  return (
    <div className="rubee-avatar" aria-label={`Rubee 69, status ${state}`}>
      <LoginRobot3D lampOn={speaking} state={state} speechAmplitude={speechAmplitude} />
    </div>
  );
}
