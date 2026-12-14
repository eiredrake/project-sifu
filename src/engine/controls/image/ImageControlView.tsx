import { useRef, useState, type CSSProperties } from 'react';
import { ImageDialog } from '../imagePicker/imagePicker';
import type { ImageViewerStyle } from './imageModel';
import './image.css';

type ImageData = {
  readonly src: string;
  readonly alt: string;
  readonly viewerStyle?: ImageViewerStyle;
};

/** Shows a full image for an existing trigger, with a themed frame and native modal focus. */
export function ImageViewer({ src, alt, viewerStyle, onClose }: ImageData & {
  readonly onClose: () => void;
}) {
  const style = {
    '--image-frame-color': viewerStyle?.frameColor,
    '--image-frame-radius': viewerStyle?.frameRadius,
    '--image-viewer-background': viewerStyle?.background,
    '--image-viewer-backdrop': viewerStyle?.backdrop,
  } as CSSProperties;
  return <ImageDialog title={alt} lightDismiss hideTitle className="shared-image-dialog"
    style={style} onClose={onClose}>
    <figure className="shared-image-frame">
      <img src={src} alt={alt} draggable={false} />
      <button type="button" className="shared-image-close" aria-label="Close image"
        onKeyDown={(event) => { if (event.key === 'Tab') event.preventDefault(); }}
        onClick={onClose}>×</button>
    </figure>
  </ImageDialog>;
}

/** Renders inline artwork as an image button or as display-only content in an existing control. */
export function ImageControl({ src, alt, viewerStyle, className, displayOnly, triggerLabel, triggerText }: ImageData & {
  readonly className?: string;
  readonly displayOnly?: boolean;
  readonly triggerLabel?: string;
  readonly triggerText?: string;
}) {
  const [opened, setOpened] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const image = <img className={className} src={src} alt={alt} draggable={false} />;
  if (displayOnly) return image;
  return <>
    <button ref={trigger} type="button" className={triggerText ? undefined : 'shared-image-trigger'}
      aria-label={triggerLabel ?? triggerText ?? 'View ' + alt} aria-haspopup="dialog"
      onClick={() => setOpened(true)}>{triggerText ?? image}</button>
    {opened && <ImageViewer src={src} alt={alt} viewerStyle={viewerStyle} onClose={() => {
      setOpened(false);
      queueMicrotask(() => trigger.current?.focus());
    }} />}
  </>;
}
