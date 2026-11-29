import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';

interface SplashScreenProps {
  durationMs?: number;
  onFinish: () => void;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({
  durationMs = 5000,
  onFinish,
}) => {
  const [secondsLeft, setSecondsLeft] = useState(Math.ceil(durationMs / 1000));

  useEffect(() => {
    const finishTimer = window.setTimeout(() => {
      onFinish();
    }, durationMs);

    const intervalTimer = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);

    return () => {
      window.clearTimeout(finishTimer);
      window.clearInterval(intervalTimer);
    };
  }, [durationMs, onFinish]);

  return (
    <motion.div
      initial={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 1.02, transition: { duration: 0.45, ease: 'easeInOut' } }}
      className="fixed inset-0 z-[200] flex flex-col items-center justify-between bg-gradient-to-b from-white via-sky-50/70 to-blue-100/70 px-6 py-10 select-none overflow-hidden"
      id="splash-screen"
    >
      {/* Subtle decorative background glows */}
      <div className="pointer-events-none absolute -top-24 -left-24 w-80 h-80 rounded-full bg-blue-400/15 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -right-24 w-80 h-80 rounded-full bg-amber-400/15 blur-3xl" />

      {/* Top row with optional Skip */}
      <div className="w-full max-w-md flex justify-end relative z-10">
        <button
          type="button"
          onClick={onFinish}
          className="text-xs font-bold text-neutral-400 hover:text-blue-700 bg-white/70 hover:bg-white px-3.5 py-1.5 rounded-full border border-neutral-200/70 shadow-xs transition-all"
          id="btn-skip-splash"
        >
          Pular {secondsLeft > 0 ? `(${secondsLeft}s)` : ''}
        </button>
      </div>

      {/* Centered Logo */}
      <motion.div
        initial={{ scale: 0.84, opacity: 0, y: 14 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 flex flex-col items-center justify-center max-w-md w-full"
      >
        <motion.img
          src="/assets/aistudio/fe8c9b3e-ecfc-4a71-9c0a-7f9c549932dd_d4f0788e.png"
          alt="Lista Certa - A lista da casa, sempre sincronizada."
          animate={{ y: [0, -6, 0] }}
          transition={{ repeat: Infinity, duration: 3.2, ease: 'easeInOut' }}
          className="w-full max-w-[330px] sm:max-w-[400px] h-auto object-contain drop-shadow-[0_18px_35px_rgba(29,78,216,0.16)]"
        />
      </motion.div>

      {/* Bottom 5s Progress Bar */}
      <div className="w-full max-w-xs space-y-2.5 relative z-10 text-center">
        <div className="w-full h-2 bg-blue-100 rounded-full overflow-hidden shadow-inner">
          <motion.div
            initial={{ width: '0%' }}
            animate={{ width: '100%' }}
            transition={{ duration: durationMs / 1000, ease: 'linear' }}
            className="h-full rounded-full bg-gradient-to-r from-blue-600 via-sky-500 to-amber-400"
          />
        </div>
        <p className="text-xs font-bold text-neutral-500 tracking-wide">
          Preparando suas listas...
        </p>
      </div>
    </motion.div>
  );
};
