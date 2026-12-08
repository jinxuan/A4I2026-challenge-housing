import type { Metro, Segment } from '../types';

export interface Preset {
  id: string;
  label: string;
  lines: Pick<Segment, 't' | 'speaker' | 'text'>[];
}

/** Sample intakes, localised to the selected metro's fixture blocks. */
export function presetsFor(metro: Metro): Preset[] {
  const [a, b, c] = metro.blocks;
  return [
    {
      id: 'heat-electrical',
      label: 'Cold radiators + water by fuse box · Monday 9am hearing',
      lines: [
        { t: 0, speaker: 'Tenant', text: `I live at ${a.number + 25} ${a.street}, on the third floor. The radiators have been cold for nine days and there is no heat at night.` },
        { t: 14, speaker: 'Tenant', text: 'There is also water dripping from the hallway ceiling right next to the fuse box, and the breaker keeps tripping.' },
        { t: 29, speaker: 'Tenant', text: 'I got court papers for nonpayment. The hearing is Monday at 9am, that is less than 72 hours from now.' },
        { t: 36, speaker: 'Tenant', text: 'I am scared we will lose our home, and I am so tired of being ignored.' },
        { t: 46, speaker: 'Counselor', text: 'Tenant prefers Spanish for follow-up calls. She held back part of the rent after telling the landlord about the heat twice.' },
      ],
    },
    {
      id: 'mold-leak',
      label: 'Mold and roof leak · hearing in 30 days',
      lines: [
        { t: 0, speaker: 'Tenant', text: `We are at ${b.number + 12} ${b.street}. There is black mold all over the bedroom wall and it keeps spreading.` },
        { t: 12, speaker: 'Tenant', text: 'The roof leaks every time it rains and the ceiling is stained. My son has asthma and it is getting worse. I am really worried about him.' },
        { t: 26, speaker: 'Tenant', text: 'The landlord gave me a notice and the court hearing is in 30 days.' },
      ],
    },
    {
      id: 'arrears-only',
      label: 'Relief only · rent arrears, no repair issues',
      lines: [
        { t: 0, speaker: 'Tenant', text: `I rent at ${c.number + 40} ${c.street}. I am two months behind on rent because my hours were reduced at work.` },
        { t: 13, speaker: 'Tenant', text: 'The apartment itself is fine, nothing is broken. I just need help catching up.' },
        { t: 24, speaker: 'Tenant', text: 'The notice says the court hearing is in 14 days.' },
      ],
    },
  ];
}
