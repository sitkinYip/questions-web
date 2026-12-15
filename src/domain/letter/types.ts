export const literaryLetterVariants = [
  "celadon",
  "nocturne",
  "postmark",
] as const;

export const letterVariants = [
  "modern",
  "classical",
  "magic",
  "aurora",
  "editorial",
  "celestial",
  ...literaryLetterVariants,
] as const;

export type LetterVariant = (typeof letterVariants)[number];

export function isLiteraryVariant(variant: LetterVariant) {
  return literaryLetterVariants.some((style) => style === variant);
}

export type LetterParagraphAlign =
  "left" | "center" | "right" | "top" | "bottom";

export interface LetterParagraph {
  content: string;
  align: LetterParagraphAlign;
  delayMs: number;
  audioUrl?: string;
}

export interface LetterCoverMeta {
  badge?: string;
  seal?: string;
  footer?: string;
  lead?: string;
  route?: string;
  stampCenter?: string;
  stampBottom?: string;
}

export interface Letter {
  id: string;
  from: string;
  variant: LetterVariant;
  title?: string;
  description?: string;
  hintText: string;
  coverMeta?: LetterCoverMeta;
  paragraphs: readonly LetterParagraph[];
  backgroundImages: readonly string[];
  coverImageUrl?: string;
  pageBackgroundUrl?: string;
  mainAudioUrl?: string;
  typingSpeedMs: number;
  revision: string;
}
