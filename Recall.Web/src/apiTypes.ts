// Response shapes of the Recall API, re-exported by api.ts.

export interface UserDto {
  id: number;
  email: string;
  displayName: string;
  role: string;
}

export interface ListResponse<T> {
  data: T[];
  links: Record<string, { href: string; method: string }>;
  meta: { page: number; pageSize: number; totalItems: number; totalPages: number };
}

export interface CourseDto {
  id: number;
  code: string;
  title: string;
  description: string;
  visibility: string;
  ownerId: number;
  ownerName: string;
  createdAt: string;
  updatedAt: string;
  /** Set on a course made with "Add to my courses": the course it was copied from. */
  copiedFromId: number | null;
  icon: string | null;
  promoted: boolean;
}

export interface TopicDto {
  id: number;
  courseId: number;
  courseTitle: string;
  title: string;
  position: number;
  summary: string;
  createdAt: string;
  updatedAt: string;
}

export interface CardDto {
  id: number;
  topicId: number;
  topicTitle: string;
  question: string;
  answer: string;
  hint: string | null;
  difficulty: number;
  tags: string;
  // Review progress: only the course owner gets these; null for everyone else.
  state: string | null;
  ease: number | null;
  intervalDays: number | null;
  reps: number | null;
  lapses: number | null;
  dueAt: string | null;
  lastReviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CardReviewDto {
  card: CardDto; // current, even on a late retry
  appliedRating: RatingId;
  nextDueAt: string;
  intervalDays: number;
  reviewedAt: string;
}

export interface DashboardDto {
  dueToday: number;
  newCount: number;
  learningCount: number;
  reviewCount: number;
  courseCount: number;
  stateBreakdown: Record<string, number>;
  /** The caller's own courses, most due + new first. */
  courses: DashboardCourse[];
}

export interface DashboardCourse {
  id: number;
  code: string;
  title: string;
  visibility: string;
  copiedFromId: number | null;
  topicCount: number;
  cardCount: number;
  dueCount: number;
  newCount: number;
  learningCount: number;
  reviewCount: number;
}

export interface ProfileDto {
  id: number;
  email: string;
  displayName: string;
  role: string;
  createdAt: string;
  courseCount: number;
  twoFactorEnabled: boolean;
}

export interface LibraryMe {
  id: number;
  name: string;
  email: string;
  role: string;
  icon: string | null;
  twoFactor: boolean;
  /** the person let fault reports carry device details; missing in a library kept by an older build */
  shareDiagnostics?: boolean;
}

export interface LibraryUser {
  id: number;
  name: string;
  icon: string | null;
  /** the server says so; a name proves nothing */
  isAdmin: boolean;
}

export interface LibraryCourse {
  id: number;
  code: string;
  title: string;
  description: string;
  visibility: string;
  ownerId: number;
  copiedFromId: number | null;
  icon: string | null;
  /** Unix time in ms. */
  updatedAt: number;
  /** When an administrator last changed it, for its owner and administrators only. */
  adminChangedAt: number | null;
  /** Marked by an administrator; missing in a library kept by an older build. */
  promoted?: boolean;
}

export interface LibraryTopic {
  id: number;
  courseId: number;
  title: string;
  summary: string;
  position: number;
}

export interface LibraryCard {
  id: number;
  topicId: number;
  question: string;
  answer: string;
  hint: string;
  difficulty: number;
  tags: string;
  // Progress: null unless the caller owns the course.
  state: string | null;
  dueInDays: number | null;
  intervalDays: number | null;
  reps: number | null;
  /** Days until due after each rating given now. */
  nextIntervals: Record<string, number> | null;
}

export interface LibraryDto {
  me: LibraryMe | null;
  users: LibraryUser[];
  courses: LibraryCourse[];
  topics: LibraryTopic[];
  cards: LibraryCard[];
  /** False: the server answers a registration with 403 SIGN_UP_CLOSED. */
  signUpOpen: boolean;
}

export interface SessionDto {
  id: string;
  startedAt: string;
  lastRotatedAt: string;
  expiresAt: string;
  rotations: number;
  active: boolean;
  current: boolean;
  /** Short label from the User-Agent; null when unknown. */
  device: string | null;
}

/** Answer of login, register and refresh. */
export interface AuthBody {
  accessToken: string;
  refreshToken: string;
  user: UserDto;
  csrfToken: string;
}

/** How well a card was remembered. */
export type RatingId = "again" | "hard" | "good" | "easy";
