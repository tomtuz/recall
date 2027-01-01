import styles from "./Avatar.module.css";
import CourseMark from "./CourseMark.tsx";

export const initials = (name = "") =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join("") || "?";

type AvatarProps = {
  name?: string;
  seed?: number | string | null;
  icon?: string | null;
  size?: "sm" | "md" | "lg" | string;
  className?: string;
};

/** A person's mark: their chosen painted picture, or the default bust toned by their id;
 *  initials only when there is no id (a guest). Decorative: the name is always written beside it. */
export default function Avatar({ name, seed, icon, size = "md", className = "" }: AvatarProps) {
  if (seed != null)
    return (
      <CourseMark
        icon={icon}
        seed={seed}
        fallback="person"
        size={size === "lg" ? "lg" : "xs"}
        className={className}
      />
    );
  return (
    <span className={`${styles.avatar} ${className}`.trim()} data-size={size} aria-hidden="true">
      {initials(name)}
    </span>
  );
}
