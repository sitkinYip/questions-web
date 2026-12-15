import { ArrowUpRightIcon } from "@phosphor-icons/react";
import { useState, type ReactNode } from "react";
import { uiCopy } from "@/config/ui-copy";
import type { Letter } from "@/domain/letter/types";
import {
  CeladonLandscape,
  CeladonSeal,
  LetterPostmark,
  NocturneMoon,
  PostageLighthouse,
} from "./LetterLiteraryArt";
import {
  LetterCornerMarks,
  LetterOrbitSeal,
  LetterStar,
  LetterStarChart,
} from "@/features/letter/LetterVariantChrome";

function CoverPicture({
  letter,
  className,
  children,
}: {
  letter: Letter;
  className: string;
  children?: ReactNode;
}) {
  const [failedImages, setFailedImages] = useState<string[]>([]);
  const coverImage = [
    letter.coverImageUrl,
    letter.backgroundImages[0],
    letter.pageBackgroundUrl,
  ].find((url) => url && !failedImages.includes(url));

  return (
    <span
      className={className}
      data-has-image={!!coverImage}
      aria-hidden="true"
    >
      {coverImage ? (
        <img
          key={coverImage}
          className="letter-cover-image"
          src={coverImage}
          alt=""
          referrerPolicy="strict-origin-when-cross-origin"
          onError={() => setFailedImages((images) => [...images, coverImage])}
        />
      ) : (
        children
      )}
    </span>
  );
}

function LetterCoverArt({ letter }: { letter: Letter }) {
  const copy = uiCopy.letterExperience;
  switch (letter.variant) {
    case "celadon":
      return (
        <span className="letter-celadon-art" aria-hidden="true">
          <span className="letter-celadon-window">
            <CoverPicture className="letter-picture" letter={letter}>
              <CeladonLandscape />
            </CoverPicture>
          </span>
          <span className="letter-celadon-inscription">
            <span className="letter-celadon-slip">
              <span>{letter.coverMeta?.badge || copy.celadonSlip}</span>
            </span>
            <CeladonSeal title={letter.title} seal={letter.coverMeta?.seal} />
          </span>
        </span>
      );
    case "nocturne":
      return (
        <span className="letter-nocturne-arch" aria-hidden="true">
          <CoverPicture className="letter-picture" letter={letter}>
            <NocturneMoon framed />
          </CoverPicture>
        </span>
      );
    case "postmark":
      return (
        <span className="letter-postal-heading" aria-hidden="true">
          <span className="letter-postal-route">
            <span>{letter.coverMeta?.badge || copy.postmark.tag}</span>
            <span>{letter.coverMeta?.route || copy.postmark.route}</span>
          </span>
          <span className="letter-postage">
            <CoverPicture className="letter-picture" letter={letter}>
              <PostageLighthouse />
            </CoverPicture>
            <LetterPostmark coverMeta={letter.coverMeta} />
          </span>
        </span>
      );
    case "editorial":
      return (
        <span className="letter-editorial-art" aria-hidden="true">
          <CoverPicture className="letter-editorial-frame" letter={letter} />
          <span className="letter-editorial-band">
            <span className="letter-editorial-stamp">
              <LetterStar className="letter-stamp-star" />
            </span>
          </span>
        </span>
      );
    default:
      return (
        <span className="letter-cover-emblem" aria-hidden="true">
          {letter.variant === "celestial" && <LetterStarChart />}
          <LetterOrbitSeal celestial={letter.variant === "celestial"} />
        </span>
      );
  }
}

function CoverHint({ letter, hint }: { letter: Letter; hint: string }) {
  const { variant, coverMeta } = letter;
  const copy = uiCopy.letterExperience;
  const action = (
    <span className="letter-cover-hint">
      {hint}
      {(variant === "editorial" || variant === "postmark") && (
        <ArrowUpRightIcon size={14} aria-hidden="true" />
      )}
    </span>
  );
  if (variant !== "celadon" && variant !== "postmark") return action;
  return (
    <span className="letter-cover-footer">
      {action}
      <span className="letter-cover-note" aria-hidden="true">
        {coverMeta?.footer ||
          (variant === "celadon"
            ? copy.label(variant)
            : copy.postmark.delivery)}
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
  const hint =
    letter.hintText.trim() ||
    variantCopy?.openHint ||
    uiCopy.gameNarrativePage.openHint;

  if (!variantCopy) {
    return (
      <button className="letter-envelope" type="button" onClick={onOpen}>
        <span className="letter-envelope-flap" aria-hidden="true" />
        <span className="letter-seal" aria-hidden="true">
          {letter.title?.[0] || hint[0] || "✦"}
        </span>
        <span className="letter-recipient">{title}</span>
        {letter.description && (
          <span className="letter-description">{letter.description}</span>
        )}
        <span className="letter-open-hint">{hint}</span>
      </button>
    );
  }

  const cover = (
    <button
      className="letter-cover"
      type="button"
      aria-label={[title, letter.description, hint].filter(Boolean).join(" ")}
      onClick={onOpen}
    >
      <LetterCoverArt letter={letter} />
      {letter.variant === "celestial" && <LetterCornerMarks />}
      <span className="letter-cover-copy">
        <span className="letter-cover-title">{title}</span>
        {letter.description && (
          <span className="letter-cover-description">{letter.description}</span>
        )}
      </span>
      <CoverHint letter={letter} hint={hint} />
    </button>
  );
  if (letter.variant !== "postmark") return cover;
  return (
    <div className="letter-postal-stage">
      <span className="letter-postal-lead" aria-hidden="true">
        {letter.coverMeta?.lead || copy.postmark.lead}
      </span>
      <div className="letter-postcard-stack">{cover}</div>
    </div>
  );
}
