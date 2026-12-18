'use client';

import React, { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { Layers, RotateCw } from 'lucide-react';

interface FlipFlashcardProps {
  cardKey: string | number;
  topicLabel: string;
  front: string;
  back: string;
  flipped: boolean;
  onToggle: () => void;
  minHeightClass?: string;
}

export function FlipFlashcard({
  cardKey,
  topicLabel,
  front,
  back,
  flipped,
  onToggle,
  minHeightClass = 'min-h-[240px]',
}: FlipFlashcardProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);

  const prefersReducedMotion = () =>
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Slide-in entrance when switching cards
  useEffect(() => {
    const el = wrapperRef.current;
    if (!el || prefersReducedMotion()) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        el,
        { opacity: 0, y: 14, scale: 0.98 },
        { opacity: 1, y: 0, scale: 1, duration: 0.35, ease: 'power2.out' }
      );
    }, wrapperRef);
    return () => ctx.revert();
  }, [cardKey]);

  // 3D Y-axis flip animation
  useEffect(() => {
    const el = innerRef.current;
    if (!el) return;
    if (prefersReducedMotion()) {
      gsap.set(el, { rotateY: flipped ? 180 : 0 });
      return;
    }
    gsap.to(el, {
      rotateY: flipped ? 180 : 0,
      duration: 0.55,
      ease: 'power2.inOut',
    });
  }, [flipped]);

  return (
    <div ref={wrapperRef} style={{ perspective: '1200px' }} className="w-full">
      <div
        ref={innerRef}
        role="button"
        tabIndex={0}
        onClick={onToggle}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onToggle();
          }
        }}
        style={{ transformStyle: 'preserve-3d' }}
        className={`relative w-full ${minHeightClass} cursor-pointer select-none`}
      >
        {/* Front Face */}
        <div
          style={{ backfaceVisibility: 'hidden' }}
          className={`glass-card p-8 ${minHeightClass} w-full flex flex-col items-center justify-center text-center space-y-4 hover:border-orange-500/40 transition-colors`}
        >
          <div className="flex items-center gap-1.5 text-xs text-orange-400 font-semibold">
            <Layers className="w-4 h-4" />
            <span>{topicLabel}</span>
          </div>
          <p className="text-lg font-bold leading-snug">{front}</p>
          <span className="text-xs text-[var(--text-muted)] flex items-center gap-1 pt-2">
            <RotateCw className="w-3.5 h-3.5" /> Click card to flip
          </span>
        </div>

        {/* Back Face */}
        <div
          style={{ backfaceVisibility: 'hidden', transform: 'rotateY(180deg)' }}
          className={`glass-card p-8 ${minHeightClass} w-full absolute inset-0 flex flex-col items-center justify-center text-center space-y-4 border-emerald-500/35 hover:border-emerald-500/60 transition-colors`}
        >
          <div className="flex items-center gap-1.5 text-xs text-emerald-400 font-semibold">
            <Layers className="w-4 h-4" />
            <span>Answer / Key Takeaway</span>
          </div>
          <p className="text-base sm:text-lg font-bold leading-snug">{back}</p>
          <span className="text-xs text-[var(--text-muted)] flex items-center gap-1 pt-2">
            <RotateCw className="w-3.5 h-3.5" /> Click card to flip back
          </span>
        </div>
      </div>
    </div>
  );
}
