'use client';

import { memo } from 'react';
import { motion } from 'framer-motion';

// Keep columns anchored at the units end so a new leading digit or an INR
// separator doesn't restart the other reels. Motion retargets interrupted rolls.
export default memo(function SlidingNumber({ text }: { text: string }) {
  return (
    <span className="inline-flex items-baseline whitespace-pre tabular-nums" aria-label={text}>
      {Array.from(text, (char, index) => {
        const place = text.length - index;
        if (!/\d/.test(char)) return <span key={place}>{char}</span>;
        return (
          <span key={place} aria-hidden="true" className="relative inline-block overflow-hidden">
            <span className="opacity-0">{char}</span>
            <motion.span
              className="alpha-reel absolute inset-x-0 top-0"
              initial={false}
              animate={{ y: `-${Number(char) * 10}%` }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            />
          </span>
        );
      })}
    </span>
  );
});
