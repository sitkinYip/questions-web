import type { GameHomeLetter } from "@/api/game.contracts";
import { classifySafeUrl } from "@/domain/content/parser";

export function isPureLottie(letter: GameHomeLetter) {
  return (
    letter.template === "immersive" &&
    letter.heroType === "lottie" &&
    Boolean(classifySafeUrl(letter.heroUrl)) &&
    letter.hideTitle === true &&
    ![letter.content, letter.subtitle, letter.badgeText].some((value) =>
      value.trim(),
    )
  );
}

export function showHomeLetterAction(letter: GameHomeLetter) {
  return (
    letter.template !== "immersive" ||
    !letter.dismissible ||
    Boolean(letter.buttonText.trim() || letter.actionUrl.trim())
  );
}
