// A window sends only what was changed in it: whatever somebody else saved meanwhile stays.
import { beforeEach, expect, it, vi } from "vitest";
import { courseActions } from "../src/courseActions.ts";

const server = { course: null, topic: null, requests: [] };
const opened = {
  course: { id: 7, title: "Harbour Words", description: "Old text", visibility: "Public" },
  topic: { id: 3, courseId: 7, title: "Knots", summary: "", position: 2 },
};

/** The page of somebody whose window is open; the server keeps the fields it is sent, as PATCH does. */
function page() {
  const tools = {
    ...{ state: { users: [], courses: [], topics: [], cards: [] }, signedIn: true, waiting: "" },
    ...{ toast: vi.fn(), setDialog: vi.fn(), sendDeletes: vi.fn() },
    shown: null,
    accept: () => false,
    reload: vi.fn(async () => {
      tools.shown = { ...server.course };
    }),
  };
  return { tools, actions: courseActions(tools) };
}
const window = ({ title, description, visibility }) => ({ title, description, visibility });

beforeEach(() => {
  server.course = { ...opened.course };
  server.topic = { ...opened.topic };
  server.requests = [];
  vi.stubGlobal("fetch", async (url, { body }) => {
    const sent = JSON.parse(body);
    server.requests.push(sent);
    const kept = Object.assign(url.includes("/topics/") ? server.topic : server.course, sent);
    return new Response(JSON.stringify(kept), { status: 200 });
  });
});

it("keeps a name somebody else gave the course, and shows it", async () => {
  const { tools, actions } = page();
  server.course.title = "Harbour Words, corrected";
  const saved = await actions.saveCourse(opened.course, {
    ...window(opened.course),
    description: "New text",
  });
  expect(saved).toBe(true);
  expect(server.requests).toEqual([{ description: "New text" }]);
  expect(tools.shown).toMatchObject({ title: "Harbour Words, corrected", description: "New text" });
});

it("leaves a course private that was made private meanwhile", async () => {
  const { tools, actions } = page();
  server.course.visibility = "Private";
  await actions.saveCourse(opened.course, { ...window(opened.course), title: "Harbour Talk" });
  expect(tools.shown).toMatchObject({ title: "Harbour Talk", visibility: "Private" });
});

it("still sends what was changed on purpose, also an emptied description", async () => {
  const { actions } = page();
  await actions.saveCourse(opened.course, {
    ...window(opened.course),
    description: "",
    visibility: "Private",
  });
  expect(server.requests).toEqual([{ description: "", visibility: "Private" }]);
});

it("asks the server nothing when nothing was changed, and closes", async () => {
  const { tools, actions } = page();
  expect(await actions.saveCourse(opened.course, window(opened.course))).toBe(true);
  expect(await actions.saveTopic(opened.topic, { title: "Knots", summary: "" })).toBe(true);
  expect(server.requests).toEqual([]);
  expect(tools.setDialog).toHaveBeenCalledTimes(2);
});

it("does the same for a topic", async () => {
  const { actions } = page();
  server.topic.title = "Knots and ropes";
  await actions.saveTopic(opened.topic, { title: "Knots", summary: "Ten of them", position: 2 });
  expect(server.requests).toEqual([{ summary: "Ten of them" }]);
  expect(server.topic.title).toBe("Knots and ropes");
});
