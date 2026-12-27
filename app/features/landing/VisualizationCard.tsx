import { Link } from 'react-router';
import styles from './VisualizationCard.module.css';
import { CARD_IMAGE_HEIGHT, CARD_IMAGE_WIDTH, cardImageSrcSet } from './cardImage';

interface VisualizationCardProps {
    to: string;
    title: string;
    // The source PNG; the AVIF/WebP variants are derived from its path (see cardImage.ts).
    image: string;
    // Fetch the image ahead of the others. Only for the image that is the largest contentful paint (today the title).
    priority?: boolean;
}

// The cards sit in three columns from the sm breakpoint (640px) up, so each image is shown at a third of the viewport
// width, and in one column below it. The first row is in view at common sizes, so no card is lazy-loaded.
const SIZES = '(min-width: 640px) 33vw, 100vw';

// `navigator.connection` is not in the DOM typings (Chromium only), so the one field read here is typed locally.
interface NavigatorWithConnection {
    connection?: { saveData?: boolean };
}

// Whether the user asked the browser to save data. Absent in Firefox and Safari, where it counts as off.
function prefersSavedData(): boolean {
    return (navigator as NavigatorWithConnection).connection?.saveData === true;
}

export function VisualizationCard({ to, title, image, priority = false }: VisualizationCardProps) {
    const thumbnail = (
        <picture>
            <source type="image/avif" srcSet={cardImageSrcSet(image, 'avif')} sizes={SIZES} />
            <source type="image/webp" srcSet={cardImageSrcSet(image, 'webp')} sizes={SIZES} />
            <img
                src={image}
                alt={title}
                width={CARD_IMAGE_WIDTH}
                height={CARD_IMAGE_HEIGHT}
                decoding="async"
                loading={priority ? 'eager' : undefined}
                fetchPriority={priority ? 'high' : undefined}
                className="aspect-[4/3] h-full w-full object-cover"
            />
        </picture>
    );

    // The caption repeats the title the image's alt already gives, so it is hidden from assistive technology: the
    // link's and the image's accessible names stay exactly the title. It is a slanted tag in the title banner's blue,
    // with heavy, spaced italic capitals and a bright edge stripe, so the cards share the banner's retro look instead of
    // a plain caption bar. It appears while the card is hovered or keyboard-focused, with the retro animation in
    // VisualizationCard.module.css, so the images stand alone at rest; on a touch screen, which has no hover, it always
    // shows.
    const caption = (
        <span
            aria-hidden="true"
            className={`absolute bottom-3 left-3 -skew-x-12 bg-brand px-4 py-1.5 text-sm font-black tracking-[0.2em] text-white uppercase italic shadow-[inset_3px_0_0_var(--color-brand-bright)] ${styles.tag}`}
        >
            {title}
        </span>
    );

    return (
        // Hover and keyboard focus fade the card slightly instead of drawing an outline; the focus ring still shows for
        // keyboard users.
        // Hover, keyboard focus or a touch starts downloading the visualizer's code (the heavy three.js chunks are not on
        // the landing page), so it is usually cached by the time the click lands. A user who asked to save data gets no
        // speculative download. The link looks and focuses exactly as before.
        <Link
            to={to}
            prefetch={prefersSavedData() ? 'none' : 'intent'}
            className={`${styles.card} relative block transition-opacity duration-200 hover:opacity-80 focus-visible:opacity-80 motion-reduce:transition-none`}
        >
            {thumbnail}
            {caption}
        </Link>
    );
}
