// Who a course is by: the administrator's mark comes from the server's word, never from a name.
import { expect, test } from "vitest";
import { stateOf } from "../src/libraryState.ts";
import { isAdmin, userById } from "../src/store.ts";

const library = {
  me: { id: 3, name: "Anna", email: "anna@example.test", role: "Contributor", icon: null },
  users: [
    { id: 1, name: "Rasa Keeper", icon: null, isAdmin: true },
    { id: 2, name: "Rasa Keeper", icon: null, isAdmin: false },
    { id: 3, name: "Anna", icon: null, isAdmin: false },
    { id: 4, name: "Kept from before the update", icon: null },
  ],
  courses: [],
  topics: [],
  cards: [],
};

test("only the person the server calls an administrator is one", () => {
  const state = stateOf(library);
  expect([1, 2, 3, 4].map((id) => isAdmin(userById(state, id)))).toEqual([
    true,
    false,
    false,
    false,
  ]);
});

test("nobody else's e-mail address is in the page", () => {
  const { users } = stateOf(library);
  expect(users.map((user) => user.email)).toEqual(["", "", "anna@example.test", ""]);
});

test("the date of an administrator's change reaches the page as the server sent it, or not at all", () => {
  const course = { id: 1, ownerId: 3, visibility: "Public", title: "A", code: "A1", description: "" };
  const { courses } = stateOf({
    ...library,
    courses: [
      { ...course, adminChangedAt: 1767225600000 },
      { ...course, id: 2, adminChangedAt: null },
    ],
  });
  expect(courses.map((c) => c.adminChangedAt)).toEqual([1767225600000, undefined]);
});
