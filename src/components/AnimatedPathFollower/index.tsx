import React from 'react';
import type { Point } from '../../types/index.ts';
import './AnimatedPathFollower.css';

interface AnimatedPathFollowerProps {
  path: Point[];
}

const AnimatedPathFollower: React.FC<AnimatedPathFollowerProps> = ({ path }) => {
  if (!path || path.length < 2) {
    return null;
  }

  const pathData = `M ${path.map(p => `${p.x} ${p.y}`).join(' L ')}`;
  const iconUnicode = '\uf70c'; // fa-person-walking

  const moveDur = 2;       // 2 seconds for movement
  const fadeOutDur = 0.5;  // 0.5 seconds to fade out
  const pauseDur = 0.5;    // 0.5 seconds pause while invisible
  const totalCycleDur = moveDur + fadeOutDur + pauseDur; // 3 seconds total loop

  return (
    <g>
      {/* This invisible animation acts as a timer to restart the loop */}
      <animate
        id="loop-timer"
        attributeName="visibility" 
        from="hidden" to="hidden"
        begin="0s;loop-timer.end"
        dur={`${totalCycleDur}s`}
      />

      {/* A group to hold the icon and apply animations to */}
      <g className="path-follower-group">
        <text
          x="0"
          y="0"
          className="path-follower-icon"
          dominantBaseline="middle"
          textAnchor="middle"
        >
          {iconUnicode}
        </text>

        {/* Opacity animation for fade-in/out effect */}
        <animate
          attributeName="opacity"
          begin="loop-timer.begin"
          dur={`${moveDur + fadeOutDur}s`}
          values="1;1;0"
          keyTimes={`0; ${moveDur / (moveDur + fadeOutDur)}; 1`}
          fill="freeze"
        />

        {/* Motion animation that follows the path */}
        <animateMotion
          begin="loop-timer.begin"
          dur={`${moveDur}s`}
          path={pathData}
          fill="freeze"
        />
      </g>
    </g>
  );
};

export default AnimatedPathFollower;