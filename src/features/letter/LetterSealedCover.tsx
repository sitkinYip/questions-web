import { ArrowUpRightIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { uiCopy } from "@/config/ui-copy";
import type { Letter } from "@/domain/letter/types";
import {
  LetterCornerMarks,
  LetterOrbitSeal,
  LetterStar,
  LetterStarChart,
} from "@/features/letter/LetterVariantChrome";

function EditorialCoverArt({ letter }: { letter: Letter }) {
  const [failedImages, setFailedImages] = useState<string[]>([]);
  const coverImage = [
    letter.coverImageUrl,
    letter.backgroundImages[0],
    letter.pageBackgroundUrl,
  ].find((url) => url && !failedImages.includes(url));

  return (
    <span className="letter-editorial-art" aria-hidden="true">
      <span className="letter-editorial-frame" data-has-image={!!coverImage}>
        {coverImage && (
          <img
            key={coverImage}
            className="letter-cover-image"
            src={coverImage}
            alt=""
            referrerPolicy="strict-origin-when-cross-origin"
            onError={() => setFailedImages((images) => [...images, coverImage])}
          />
        )}
      </span>
      <span className="letter-editorial-band">
        <span className="letter-editorial-stamp">
          <LetterStar className="letter-stamp-star" />
        </span>
      </span>
    </span>
  );
}

export function LetterSealedCover({
  letter,
  onOpen,
}: {
  letter: Letter;
  onOpen: () => void;
}) {
  const copy = uiCopy.letterExperience;
  const variantCopy = copy.variants[letter.variant];
  const title = letter.title || copy.untitled;

  if (!variantCopy) {
    return (
      <button className="letter-envelope" type="button" onClick={onOpen}>
        <span className="letter-envelope-flap" aria-hidden="true" />
        <span className="letter-seal" aria-hidden="true">
          {letter.title?.[0] || letter.hintText[0] || "✦"}
        </span>
        <span className="letter-recipient">{title}</span>
        {letter.description && (
          <span className="letter-description">{letter.description}</span>
        )}
        <span className="letter-open-hint">{letter.hintText}</span>
      </button>
    );
  }

  const editorial = letter.variant === "editorial";
  const celestial = letter.variant === "celestial";

  return (
    <button className="letter-cover" type="button" onClick={onOpen}>
      {editorial ? (
        <EditorialCoverArt letter={letter} />
      ) : (
        <span className="letter-cover-emblem" aria-hidden="true">
          {celestial && <LetterStarChart />}
          <LetterOrbitSeal celestial={celestial} />
        </span>
      )}
      {celestial && <LetterCornerMarks />}
      <span className="letter-cover-copy">
        <span className="letter-cover-title">{title}</span>
        {letter.description && (
          <span className="letter-cover-description">{letter.description}</span>
        )}
      </span>
      <span className="letter-cover-hint">
        {letter.hintText || variantCopy.openHint}
        {editorial && <ArrowUpRightIcon size={14} aria-hidden="true" />}
      </span>
    </button>
  );
}
