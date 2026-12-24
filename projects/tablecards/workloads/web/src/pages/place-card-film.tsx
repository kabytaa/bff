import { excelPath } from '../search-metadata';
import { useEffect, useRef, useState } from 'react';

const film = '/media/olivia.mp4?v=5';
const stream = '/media/olivia-v5/index.m3u8';
const poster = '/olivia.webp';

type Playback = 'idle' | 'playing' | 'retry' | typeof stream | typeof film;

export function PlaceCardFilm({ prerender }: { prerender: boolean }) {
  const player = useRef<HTMLVideoElement>(null);
  const [playback, setPlayback] = useState<Playback>('idle');
  const opened = playback !== 'idle';
  const starting = playback === stream || playback === film;

  function recover(video: HTMLVideoElement) {
    // Use the ordinary MP4 once if the native stream fails to start.
    if (video.getAttribute('src') === stream && !video.currentTime) {
      void start(video, film);
    } else {
      setPlayback('retry');
    }
  }

  async function start(
    video: HTMLVideoElement,
    source: typeof stream | typeof film,
  ) {
    try {
      if (video.getAttribute('src') !== source || video.error) {
        video.src = source;
        video.load();
      }
      // Use the original tap before any render, focus change or async work.
      const request = video.play();
      setPlayback(source);
      await request;
    } catch (error) {
      // Ignore the old promise if a media error already switched sources.
      if (video.getAttribute('src') !== source) return;
      if (
        video.error ||
        (error instanceof DOMException && error.name === 'NotSupportedError')
      ) {
        recover(video);
      } else {
        setPlayback('retry');
      }
    }
  }

  function play() {
    const video = player.current;
    if (!video) return;
    // Native HLS avoids the large byte-range requests of an inline MP4 on iOS.
    const useStream =
      video.getAttribute('src') !== film &&
      video.canPlayType('application/vnd.apple.mpegurl');
    void start(video, useStream ? stream : film);
    video.focus({ preventScroll: true });
  }

  useEffect(() => {
    if (!starting) return;
    const timeout = window.setTimeout(() => {
      const video = player.current;
      if (
        !video ||
        video.currentTime > 0 ||
        video.getAttribute('src') !== playback
      )
        return;
      if (video.paused) setPlayback('retry');
      else recover(video);
    }, 8000);
    return () => window.clearTimeout(timeout);
  }, [starting, playback]);

  const cover = (
    <>
      <img src={poster} width="1056" height="594" fetchPriority="high" alt="" />
      <span className="film-label">
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <path fill="currentColor" d="M3 1 15 8 3 15Z" />
        </svg>
        Watch how it works <span>0:45</span>
      </span>
    </>
  );

  return (
    <figure className="place-card-film">
      <div className="film-frame">
        {!prerender && (
          <video
            ref={player}
            aria-label="How to make folded place cards for your event"
            controls
            aria-hidden={!opened}
            tabIndex={opened ? 0 : -1}
            onTimeUpdate={({ currentTarget }) => {
              if (playback !== 'playing' && currentTarget.currentTime > 0)
                setPlayback('playing');
            }}
            onLoadedMetadata={({ currentTarget }) => {
              // WebKit can leave the default track disabled for inline video.
              const captions = currentTarget.textTracks[0];
              if (captions) captions.mode = 'showing';
            }}
            playsInline
            poster={poster}
            preload="none"
            onError={({ target, currentTarget }) => {
              if (target === currentTarget && currentTarget.error)
                recover(currentTarget);
            }}
          >
            {opened && (
              <track
                default
                kind="captions"
                src="/olivia.en.vtt?v=5"
                srcLang="en"
                label="English"
              />
            )}
          </video>
        )}
        {!opened &&
          (prerender ? (
            <>
              <div className="film-cover" aria-hidden="true">
                {cover}
              </div>
              <noscript>
                <a
                  className="film-cover"
                  href={film}
                  aria-label="Watch how it works"
                />
              </noscript>
            </>
          ) : (
            <button type="button" className="film-cover" onClick={play}>
              {cover}
            </button>
          ))}
        {starting && (
          <span className="film-loading" role="status">
            Loading video…
          </span>
        )}
      </div>
      {playback === 'retry' && (
        <div className="film-alternative">
          <span role="status">Playback didn’t start.</span>
          <button type="button" className="text-button" onClick={play}>
            Try again
          </button>
        </div>
      )}
      <figcaption>
        <div className="film-links">
          <a
            className="sample-link"
            href="/sample-place-cards.pdf"
            target="_blank"
            rel="noopener"
          >
            <svg
              width="19"
              height="19"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4" />
            </svg>
            Open sample PDF
          </a>
          <a className="sample-link" href="/sample-guest-list.csv" download>
            Download sample CSV
          </a>
        </div>
        <span>
          Try the samples without an account. Each US Letter sheet makes four
          folded cards, 3½ × 2 inches each, with names on both sides. Print at
          Actual Size.
        </span>
        <a className="sample-link" href={excelPath}>
          How to print place cards from Excel <span aria-hidden="true">→</span>
        </a>
      </figcaption>
    </figure>
  );
}

export function FilmCredit() {
  return (
    <small className="film-credit">
      Film music:{' '}
      <a href="https://www.scottbuckley.com.au/library/growing-up/">
        “Growing Up” by Scott Buckley
      </a>{' '}
      · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> ·
      Excerpt mixed with narration.
    </small>
  );
}
