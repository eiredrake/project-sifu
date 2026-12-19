import { faPause } from '@fortawesome/free-solid-svg-icons/faPause';
import { faPlay } from '@fortawesome/free-solid-svg-icons/faPlay';
import { MenuIcon } from '../../../ui/MenuIcon';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { ImageDialog } from '../imagePicker/ImagePickerView';
import { narrationRange, narrationStyleKeys, type Narration, type NarrationBlock } from './narration';
import './narration.css';

const themeProperties = {
  background: '--narration-background', color: '--narration-color', border: '--narration-border',
  font: '--narration-font', fontSize: '--narration-font-size', pageBackground: '--narration-page-background',
  controlBackground: '--narration-control-background', controlColor: '--narration-control-color',
} as const;

/** Renders authored blocks without treating module text as HTML. */
function Blocks({ blocks }: { blocks: readonly NarrationBlock[] }) {
  return blocks.map((block, index) => block.kind === 'text'
    ? <p key={index} data-align={block.align}>{block.text}</p>
    : <img key={index} src={block.source} alt={block.alt} draggable={false} />);
}

/** Opens a themed reader for credits-style scrolling, slides, and books. */
export function NarrationDialog({ narration, speed, onClose }: {
  narration: Narration;
  speed: number;
  onClose: () => void;
}) {
  const isScroll = narration.mode === 'scroll';
  const cover = narration.mode === 'book' ? narration.cover : undefined;
  const pages = isScroll ? [] : cover ? [cover, ...narration.pages] : narration.pages;
  const viewport = useRef<HTMLDivElement>(null);
  const writtenTop = useRef(0);
  const gesture = useRef<{ x: number; y: number; moved: boolean }>(undefined);
  const [playing, setPlaying] = useState(() =>
    isScroll && !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [atEnd, setAtEnd] = useState(false);
  useLayoutEffect(() => {
    const area = viewport.current;
    if (isScroll && area && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      area.scrollTop = area.clientHeight;
      writtenTop.current = area.scrollTop;
    }
  }, [isScroll]);

  const [index, setIndex] = useState(0);
  const [wide, setWide] = useState(() => window.matchMedia('(min-width: 56rem)').matches);
  const spread = narration.mode === 'book' && wide;
  const { start, end } = narrationRange(index, pages.length, spread, Boolean(cover));

  useEffect(() => {
    if (narration.mode !== 'book') return;
    const media = window.matchMedia('(min-width: 56rem)');
    /** Updates the spread when the viewport changes. */
    function update() { setWide(media.matches); }
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [narration.mode]);

  useLayoutEffect(() => {
    if (!isScroll && viewport.current) viewport.current.scrollTop = 0;
  }, [isScroll, start, end]);

  useEffect(() => {
    const area = viewport.current;
    if (!isScroll || !playing || !area) return;
    let frame = 0;
    let lastTime: number | undefined;
    let position = area.scrollTop;
    /** Advances smoothly while respecting manual scrollbar and touch movement. */
    function advance(time: number) {
      if (!area) return;
      if (area.scrollTop !== writtenTop.current) {
        setPlaying(false);
        return;
      }
      if (lastTime !== undefined) position += Math.min(time - lastTime, 64) * speed / 1000;
      lastTime = time;
      area.scrollTop = position;
      writtenTop.current = area.scrollTop;
      if (area.scrollTop >= area.scrollHeight - area.clientHeight - 1) {
        setAtEnd(true);
        setPlaying(false);
      }
      else frame = window.requestAnimationFrame(advance);
    }
    writtenTop.current = area.scrollTop;
    frame = window.requestAnimationFrame(advance);
    return () => window.cancelAnimationFrame(frame);
  }, [isScroll, playing, speed]);

  /** Changes pages by the current spread width. */
  function turn(forward: boolean) {
    if (forward && end < pages.length) setIndex(end);
    if (!forward && start > 0) setIndex(start - 1);
  }

  const style = Object.fromEntries(narrationStyleKeys.flatMap((key) => narration.theme?.[key] === undefined
    ? [] : [[themeProperties[key], narration.theme[key]]])) as CSSProperties;

  return <ImageDialog title={narration.title} className="narration-dialog" style={style}
    hideTitle lightDismiss onClose={onClose}>
    <div className="narration-frame" onKeyDown={(event) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      if (isScroll && !atEnd && event.code === 'Space' && event.target === viewport.current) {
        event.preventDefault();
        setPlaying((value) => !value);
      } else if (!isScroll && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
        event.preventDefault();
        turn(event.key === 'ArrowRight');
      }
    }}>
      <header className="narration-header">
        <span>{narration.title}</span>
        {!isScroll && <button type="button" className="narration-close" aria-label="Close narration"
          onClick={onClose}>×</button>}
      </header>
      <div className="narration-viewport" ref={viewport} tabIndex={0} role="region" aria-label="Reading area"
        onWheel={() => { if (isScroll) setPlaying(false); }}
        onScroll={(event) => {
          if (!isScroll) return;
          const { scrollTop, scrollHeight, clientHeight } = event.currentTarget;
          setAtEnd(scrollTop >= scrollHeight - clientHeight - 1);
          if (scrollTop !== writtenTop.current) setPlaying(false);
        }}
        onPointerDown={(event) => {
          const area = event.currentTarget;
          const bounds = area.getBoundingClientRect();
          const scrollbar = event.clientX - bounds.left >= area.clientWidth;
          gesture.current = { x: event.clientX, y: event.clientY, moved: scrollbar };
          if (isScroll && scrollbar) setPlaying(false);
        }}
        onPointerMove={(event) => {
          if (!isScroll || !gesture.current || (!event.buttons && event.pointerType !== 'touch')) return;
          if (Math.hypot(event.clientX - gesture.current.x, event.clientY - gesture.current.y) > 8) {
            gesture.current.moved = true;
            setPlaying(false);
          }
        }}
        onPointerCancel={() => { if (isScroll) setPlaying(false); }}
        onClick={(event) => {
          if (!isScroll || atEnd || gesture.current?.moved) return;
          const bounds = event.currentTarget.getBoundingClientRect();
          const position = (event.clientX - bounds.left) / bounds.width;
          if (position >= .2 && position <= .8) setPlaying((value) => !value);
        }}>
        {narration.mode === 'scroll' ? <>
          <div className="narration-scroll-inset" aria-hidden="true" />
          <div className="narration-page"><Blocks blocks={narration.blocks} /></div>
        </> : <div className="narration-pages" data-spread={end - start === 2}>
          {pages.slice(start, end).map((page, relative) =>
            <article className="narration-page" key={start + relative}><Blocks blocks={page} /></article>)}
        </div>}
      </div>
      <footer className="narration-controls">
        {isScroll ? <>
          {!atEnd && <button type="button" aria-label={playing ? 'Pause' : 'Resume'}
            onClick={() => setPlaying(!playing)}><MenuIcon definition={playing ? faPause : faPlay} /></button>}
          <button type="button" onClick={onClose}>Close</button>
        </> : <>
          <button type="button" disabled={start === 0} onClick={() => turn(false)}>Previous</button>
          <output aria-live="polite">{cover && start === 0 ? 'Cover' :
            'Page ' + (start + 1 - Number(Boolean(cover))) +
            (end - start > 1 ? '–' + (end - Number(Boolean(cover))) : '') + ' of ' + narration.pages.length}</output>
          <button type="button" disabled={end === pages.length} onClick={() => turn(true)}>Next</button>
        </>}
      </footer>
    </div>
  </ImageDialog>;
}
