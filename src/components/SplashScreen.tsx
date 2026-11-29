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
      className="fixed inset-0 z-[200] flex flex-col items-center justify-between bg-neutral-950 px-6 py-10 select-none overflow-hidden"
      id="splash-screen"
    >
      {/* 1080x1920 (9:16) Supermarket Background */}
      <img
        src="/assets/aistudio/790432af-dcca-4bcf-b62a-dc73a80b54f9_ce80c479.png"
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 w-full h-full object-cover object-center"
      />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/35 via-white/25 to-black/65" />

      {/* Top row with optional Skip */}
      <div className="w-full max-w-md flex justify-end relative z-10">
        <button
          type="button"
          onClick={onFinish}
          className="text-xs font-bold text-neutral-700 hover:text-blue-700 bg-white/85 hover:bg-white backdrop-blur-md px-3.5 py-1.5 rounded-full border border-white/80 shadow-md transition-all"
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
        <div className="pointer-events-none absolute inset-4 bg-white/65 blur-3xl rounded-full" />
        <motion.img
          src="/assets/aistudio/fe8c9b3e-ecfc-4a71-9c0a-7f9c549932dd_d4f0788e.png"
          alt="Lista Certa - A lista da casa, sempre sincronizada."
          animate={{ y: [0, -6, 0] }}
          transition={{ repeat: Infinity, duration: 3.2, ease: 'easeInOut' }}
          className="relative w-full max-w-[330px] sm:max-w-[400px] h-auto object-contain drop-shadow-[0_18px_35px_rgba(0,0,0,0.28)]"
        />
      </motion.div>

      {/* Bottom 5s Progress Bar */}
      <div className="w-full max-w-xs space-y-2.5 relative z-10 text-center">
        <div className="w-full h-2.5 bg-white/30 backdrop-blur-md rounded-full overflow-hidden shadow-inner border border-white/30">
          <motion.div
            initial={{ width: '0%' }}
            animate={{ width: '100%' }}
            transition={{ duration: durationMs / 1000, ease: 'linear' }}
            className="h-full rounded-full bg-gradient-to-r from-blue-600 via-sky-400 to-amber-400"
          />
        </div>
        <p className="text-xs font-bold text-white tracking-wide drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]">
          Preparando suas listas...
        </p>
      </div>
    </motion.div>
  );
};
