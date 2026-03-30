import {
  type KeyboardEvent as ReactKeyboardEvent,
  useEffect,
  useRef,
} from "react";
import type { Locale } from "../i18n/ui";
import { useI18n } from "../i18n/useI18n";
import {
  animateRalofBubbleText,
  type RalofBubbleTextAnimationController,
} from "../utils/animateRalofBubbleText";
import {
  ralofBubbleTracker,
  type ScreenAnchorState,
} from "../utils/ralofBubbleTracker";
import { useRalofTalk } from "./hooks/useRalofTalk";

interface RpgChatProps {
  locale?: Locale;
}

const RpgChat = ({ locale }: RpgChatProps) => {
  const sectionRef = useRef<HTMLElement | null>(null);
  const bubbleRef = useRef<HTMLDivElement | null>(null);
  const dialogueTextRef = useRef<HTMLSpanElement | null>(null);
  const textAnimationRef = useRef<RalofBubbleTextAnimationController | null>(
    null,
  );
  const { t } = useI18n({ locale });
  const { node, phase, onAnswerFinished, selectOption, resetConversation } =
    useRalofTalk(t);

  useEffect(() => {
    const sectionElement = sectionRef.current;
    if (!sectionElement) {
      return;
    }

    let frameId = 0;

    const applyScrollFade = () => {
      frameId = 0;
      const fadeDistance = Math.max(window.innerHeight * 0.35, 1);
      const progress = Math.min(Math.max(window.scrollY / fadeDistance, 0), 1);
      sectionElement.style.opacity = String(1 - progress);
      sectionElement.style.pointerEvents = progress >= 1 ? "none" : "auto";
    };

    const queueScrollFade = () => {
      if (frameId !== 0) {
        return;
      }

      frameId = window.requestAnimationFrame(applyScrollFade);
    };

    applyScrollFade();

    window.addEventListener("scroll", queueScrollFade, { passive: true });
    window.addEventListener("resize", queueScrollFade);

    return () => {
      window.removeEventListener("scroll", queueScrollFade);
      window.removeEventListener("resize", queueScrollFade);
      if (frameId !== 0) {
        window.cancelAnimationFrame(frameId);
      }
    };
  }, []);

  useEffect(() => {
    const clamp = (value: number, min: number, max: number) => {
      return Math.min(Math.max(value, min), max);
    };

    const applyBubblePosition = (state: ScreenAnchorState) => {
      const element = bubbleRef.current;
      if (!element) {
        return;
      }

      if (!state.initialized) {
        element.style.opacity = "0";
        return;
      }

      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;
      const bubbleWidth = element.offsetWidth;
      const bubbleHeight = element.offsetHeight;
      const margin = 12;

      const clampedX = clamp(
        state.x,
        margin + bubbleWidth / 2,
        viewportWidth - margin - bubbleWidth / 2,
      );
      const clampedY = clamp(
        state.y,
        margin + bubbleHeight,
        viewportHeight - margin,
      );
      element.style.transform = `translate(${clampedX}px, ${clampedY}px) translate(-50%, -100%)`;
      element.style.opacity = state.visible ? "1" : "0";
    };

    applyBubblePosition(ralofBubbleTracker.getState());
    return ralofBubbleTracker.subscribe(applyBubblePosition);
  }, []);

  useEffect(() => {
    if (phase !== "answering") {
      return;
    }

    const dialogueElement = dialogueTextRef.current;
    if (!dialogueElement) {
      return;
    }

    const animation = animateRalofBubbleText(dialogueElement, node.text, {
      onComplete: onAnswerFinished,
    });
    textAnimationRef.current = animation;

    return () => {
      animation.cancel();
      if (textAnimationRef.current === animation) {
        textAnimationRef.current = null;
      }
    };
  }, [node.text, onAnswerFinished, phase]);

  useEffect(() => {
    if (phase !== "answering") {
      return;
    }

    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Enter") {
        return;
      }

      textAnimationRef.current?.complete();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [phase]);

  const skipCurrentAnswer = () => {
    if (phase !== "answering") {
      return;
    }

    textAnimationRef.current?.complete();
  };
  const skipWithKeyboard = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Enter") {
      skipCurrentAnswer();
    }
  };

  return (
    <section ref={sectionRef} className="h-screen w-full bg-transparent">
      <div
        role="application"
        onClick={skipCurrentAnswer}
        onKeyDown={skipWithKeyboard}
        className="w-full h-full flex flex-col justify-end items-end"
      >
        <div
          ref={bubbleRef}
          className="absolute left-0 top-0 z-20 max-w-50 md:max-w-125 text-xs md:text-sm text-shadow-2xs mx-1 md:mx-10 rounded-lg border border-white/20 bg-black/40 p-2 md:p-4 text-white backdrop-blur-sm my-1 md:my-8 pointer-events-none transition-[transform,opacity] duration-120 ease-linear"
          style={{ willChange: "transform, opacity", opacity: 0 }}
        >
          <p className="pointer-events-auto">
            <strong className="text-red-400 mr-2">{node.speaker}:</strong>
            <span ref={dialogueTextRef}></span>
          </p>
        </div>
        {phase === "idle" && (
          <div className="z-20 w-50 md:w-125 text-xs md:text-sm text-shadow-2xs mx-1 md:mx-10 rounded-lg border border-white/20 bg-black/40 p-2 md:p-4 text-white backdrop-blur-sm my-1 md:my-8 pointer-events-none transition-[transform,opacity] duration-120 ease-linear">
            <div className="mt-3 flex flex-col gap-2 pointer-events-auto">
              {node.options.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => selectOption(option.id)}
                  className="rounded-md border border-white/15 bg-white/6 px-3 py-2 text-left text-white/95 hover:bg-white/14 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/80"
                >
                  {option.label}
                </button>
              ))}

              {node.options.length === 0 && (
                <button
                  type="button"
                  onClick={resetConversation}
                  className="rounded-md border border-white/15 bg-white/6 px-3 py-2 text-left text-white/95 hover:bg-white/14 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/80"
                >
                  {t("rpg.restart")}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};

export default RpgChat;
