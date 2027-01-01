import type { ReactNode } from "react";
import styles from "./RatingFace.module.css";

// The disc is the head, so only the features are drawn: the expression carries the order of
// the ratings as plainly as the colour does (and without it).
const EYES = (
  <>
    <circle cx="8.9" cy="10" r="1.2" fill="currentColor" stroke="none" />
    <circle cx="15.1" cy="10" r="1.2" fill="currentColor" stroke="none" />
  </>
);
const FEATURES: Record<string, ReactNode> = {
  again: (
    <>
      {EYES}
      <path d="M8.7 16.5c.9-1.1 2-1.65 3.3-1.65s2.4.55 3.3 1.65" />
    </>
  ),
  hard: (
    <>
      {EYES}
      <path d="M8.6 15.6c.75-.6 1.5-.6 2.25 0s1.5.6 2.25 0 1.5-.6 2.25 0" />
    </>
  ),
  good: (
    <>
      {EYES}
      <path d="M8.5 14c.9 1.4 2.05 2.1 3.5 2.1s2.6-.7 3.5-2.1" />
    </>
  ),
  easy: (
    <>
      <path d="M7.4 10.7c.45-.8 1.05-1.2 1.75-1.2s1.3.4 1.75 1.2M13.1 10.7c.45-.8 1.05-1.2 1.75-1.2s1.3.4 1.75 1.2" />
      <path d="M7.9 13.3h8.2c-.35 2.4-1.85 3.8-4.1 3.8s-3.75-1.4-4.1-3.8Z" fill="currentColor" />
    </>
  ),
};

/** A rating's face on its coloured disc (again, hard, good, easy); always decorative. */
export default function RatingFace({
  rating,
  className = "",
}: {
  rating: string;
  className?: string;
}) {
  return (
    <span className={`${styles.face} ${className}`.trim()} data-rating={rating} aria-hidden="true">
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        focusable="false"
      >
        {FEATURES[rating]}
      </svg>
    </span>
  );
}
