'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, Pause, Play } from '@/lib/icons';
import { artworkUrl } from '@/data/catalogue';

export type Slide = {
  /** Short label under its progress bar: "Home", "Custom". */
  tab: string;
  eyebrow: string;
  title: string;
  lede: string;
  /** The still: shown alone, or as the video's poster while it loads. */
  image: string;
  alt: string;
  /**
   * A short muted loop played inside the frame instead of the still, from
   * /public/video. Vertical phone footage suits the portrait slot.
   */
  video?: string;
  /** How long this slide stays, when it should not be the usual 6.5 seconds (a longer clip). */
  dwellMs?: number;
  /** Where the photograph's subject sits, so a crop never cuts it off. */
  focus?: string;
  primary: { label: string; href: string };
  secondary?: { label: string; href: string };
};

/** How long each slide stays: long enough to read the headline and reach a button, short enough to feel alive. */
const DWELL_MS = 6500;

/**
 * The home page banner, as a slow carousel.
 *
 * CALM ON PURPOSE. One slide every six and a half seconds, a crossfade rather
 * than a slide, and a zoom so slow it reads as the photograph breathing rather
 * than moving. The words change with the picture, so each slide says one thing
 * and offers its own next step.
 *
 * IT STOPS WHEN IT SHOULD: while a pointer is over it or a finger is on it,
 * while anything inside has focus, when the tab is in the background, when
 * the visitor asks their device for reduced motion, and whenever the pause
 * button is pressed. Moving content with no way to stop it is both an
 * accessibility failure and the quickest way to make a shop feel pushy.
 */
export function HeroCarousel({ slides }: { slides: Slide[] }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [held, setHeld] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [saveData, setSaveData] = useState(true);
  const [cycle, setCycle] = useState(0);
  const touch = useRef<number | null>(null);

  const count = slides.length;
  const go = useCallback((next: number) => {
    setIndex(((next % count) + count) % count);
    setCycle((value) => value + 1);
  }, [count]);

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(query.matches);
    update();
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    setSaveData(Boolean(connection?.saveData || ['slow-2g', '2g'].includes(connection?.effectiveType ?? '')));
    query.addEventListener('change', update);
    const visibility = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', visibility);
    return () => { query.removeEventListener('change', update); document.removeEventListener('visibilitychange', visibility); };
  }, []);

  // Preload the next picture so the crossfade never shows a blank.
  useEffect(() => {
    if (saveData || reduced) return;
    const next = slides[(index + 1) % count];
    if (next) { const image = new Image(); image.src = artworkUrl(next.image); }
  }, [index, count, slides, saveData, reduced]);

  const running = !paused && !held && !reduced && !hidden && count > 1;
  const dwell = slides[index]?.dwellMs ?? DWELL_MS;
  useEffect(() => {
    if (!running) return;
    const timer = window.setTimeout(() => go(index + 1), dwell);
    return () => window.clearTimeout(timer);
  }, [running, index, cycle, go, dwell]);

  // Only the slide on screen plays, from the start each time it comes round.
  // Pause and reduced motion stop it too: the poster stays, nothing moves.
  const videos = useRef(new Map<number, HTMLVideoElement>());
  const lastIndex = useRef(-1);
  useEffect(() => {
    const arrived = lastIndex.current !== index;
    lastIndex.current = index;
    const still = paused || reduced || hidden || saveData;
    videos.current.forEach((video, position) => {
      if (position !== index) { video.pause(); return; }
      if (arrived) video.currentTime = 0;
      if (still) { video.pause(); return; }
      // Autoplay can be refused (data saver); the poster then simply stays.
      video.play().catch(() => {});
    });
  }, [index, paused, reduced, hidden, saveData]);

  function onKey(event: React.KeyboardEvent) {
    if (event.key === 'ArrowRight') { event.preventDefault(); go(index + 1); }
    if (event.key === 'ArrowLeft') { event.preventDefault(); go(index - 1); }
  }

  const slide = slides[index];

  return (
    <section
      className="hc"
      aria-roledescription="carousel"
      aria-label="Featured"
      data-running={running ? 'true' : 'false'}
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setHeld(false); }}
      onKeyDown={onKey}
      style={{ ['--hc-dwell' as string]: `${dwell}ms` }}
    >
      <div className="shell hc-inner">
        {/* The words. Every slide's copy sits in the same grid cell, so the
            block is always as tall as the longest one and nothing below it
            jumps when the text changes. */}
        <div className="hc-copy">
          {slides.map((entry, position) => (
            <div key={entry.tab} className="hc-text" data-active={position === index ? 'true' : 'false'}
              aria-hidden={position !== index} role="group" aria-roledescription="slide" aria-label={`${position + 1} of ${count}: ${entry.tab}`}>
              <p className="eyebrow">{entry.eyebrow}</p>
              {/* One page heading: the first slide's. The rest look the same but are h2s. */}
              {position === 0 ? <h1 className="hc-title">{entry.title}</h1> : <h2 className="hc-title">{entry.title}</h2>}
              <p className="hc-lede">{entry.lede}</p>
              <div className="hero-actions">
                <a className="btn btn-solid" href={entry.primary.href} tabIndex={position === index ? 0 : -1}>{entry.primary.label} <ArrowRight size={16} /></a>
                {entry.secondary ? (
                  <a className="btn btn-line" href={entry.secondary.href} tabIndex={position === index ? 0 : -1}
                    {...(entry.secondary.href.startsWith('http') ? { target: '_blank', rel: 'noreferrer' } : {})}>
                    {entry.secondary.label}
                  </a>
                ) : null}
              </div>
            </div>
          ))}
        </div>

        {/* The pictures, stacked and crossfaded. */}
        <div
          className="hc-art"
          onTouchStart={(event) => { touch.current = event.touches[0].clientX; setHeld(true); }}
          onTouchEnd={(event) => {
            const start = touch.current;
            touch.current = null;
            setHeld(false);
            if (start === null) return;
            const moved = event.changedTouches[0].clientX - start;
            if (Math.abs(moved) > 40) go(index + (moved < 0 ? 1 : -1));
          }}
        >
          {slides.map((entry, position) => (
            <div key={`backdrop-${entry.tab}`} className="hc-backdrop" aria-hidden="true"
              data-active={position === index ? 'true' : 'false'}
              style={{ backgroundImage: position === index || position === (index + 1) % count ? `url(${artworkUrl(entry.image)})` : undefined }} />
          ))}
          {slides.map((entry, position) => entry.video ? (
            <video
              key={entry.video}
              ref={(element) => { if (element) videos.current.set(position, element); else videos.current.delete(position); }}
              className="hc-img hc-video"
              data-active={position === index ? 'true' : 'false'}
              poster={artworkUrl(entry.image)}
              src={!saveData && !reduced && position === index ? entry.video : undefined}
              muted
              loop
              playsInline
              disablePictureInPicture
              // Fetch only the visible clip, respecting data saver and reduced motion.
              preload={!saveData && !reduced && position === index ? 'auto' : 'none'}
              aria-label={entry.alt}
              aria-hidden={position !== index}
              style={{ objectPosition: entry.focus ?? 'center' }}
            >
            </video>
          ) : (
            <img
              key={entry.image}
              src={artworkUrl(entry.image)}
              alt={position === index ? entry.alt : ''}
              aria-hidden={position !== index}
              className="hc-img"
              data-active={position === index ? 'true' : 'false'}
              style={{ objectPosition: entry.focus ?? 'center' }}
              loading={position === 0 ? 'eager' : 'lazy'}
              decoding="async"
              {...(position === 0 ? { fetchPriority: 'high' as const } : {})}
            />
          ))}
          <div className="hc-arrows">
            <button type="button" onClick={() => go(index - 1)} aria-label="Previous slide"><ChevronLeft size={18} /></button>
            <button type="button" onClick={() => go(index + 1)} aria-label="Next slide"><ChevronRight size={18} /></button>
          </div>
        </div>

        <div className="hc-nav">
          <div className="hc-bars" role="tablist" aria-label="Choose a slide">
            {slides.map((entry, position) => (
              <button key={entry.tab} type="button" role="tab" aria-selected={position === index}
                aria-label={`${entry.tab}, slide ${position + 1} of ${count}`} onClick={() => go(position)}
                className={position < index ? 'is-done' : position === index ? 'is-now' : ''}>
                <i><b key={position === index ? `run-${cycle}` : 'still'} /></i>
                <span>{entry.tab}</span>
              </button>
            ))}
          </div>
          {count > 1 && !reduced ? (
            <button type="button" className="hc-pause" onClick={() => setPaused((value) => !value)}
              aria-label={paused ? 'Play the slides' : 'Pause the slides'} aria-pressed={paused}>
              {paused ? <Play size={14} /> : <Pause size={14} />}
            </button>
          ) : null}
        </div>
      </div>
      <span className="visually-hidden" aria-live="polite">{running ? '' : `${slide.tab}: ${slide.title}`}</span>
    </section>
  );
}
