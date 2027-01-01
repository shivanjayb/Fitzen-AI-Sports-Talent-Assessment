import { GlassSegmented } from '@zakisheriff/liquid-glass';
import { useState } from 'react';
import { exerciseById } from '@fitzen/engines';
import { Athlete } from '../app/Figure';
import { transition } from '../app/motion';

/** Loaded near the viewport: the landing page itself needs neither the exercise engine nor the 3D code. */
const MOVES = [['back-squat', 'Squat'], ['conventional-deadlift', 'Deadlift'], ['countermovement-jump', 'Jump'], ['warrior-ii', 'Warrior II']] as const;

export default function MotionStudy() {
  const [move, setMove] = useState(0);
  const def = exerciseById(MOVES[move]![0])!;
  return <div className="ld-demo">
    <div className="ld-study"><Athlete def={def} /></div>
    <GlassSegmented options={MOVES.map((m) => m[1])} aria-label="Movements in 3D" value={move} onChange={(i) => transition(() => setMove(i))} />
  </div>;
}
