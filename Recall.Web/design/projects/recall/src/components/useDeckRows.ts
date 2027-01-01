import { useState } from "react";
import { shortText } from "../cardText.ts";
import { DECK_ORDERS, type DueCard, inOrder } from "../themes/decks.ts";

type Topic = { id: string | number; title: string };
type Card = DueCard & { question: string; answer: string };

/** Search, topic selection and order are identical in every deck window. */
export default function useDeckRows<C extends Card, T extends Topic>(
  cards: { card: C; topic: T }[],
  topics: T[],
  owned: boolean,
  pageSize = 25,
) {
  const [search, searchFor] = useState("");
  const [chosen, choose] = useState("");
  const [order, sort] = useState(owned ? "due" : "deck");
  const [page, setPage] = useState(1);
  const setSearch = (value: string) => {
    searchFor(value);
    setPage(1);
  };
  const setChosen = (value: string) => {
    choose(value);
    setPage(1);
  };
  const words = search.trim().toLocaleLowerCase();
  const filled = topics.filter((t) => cards.some(({ topic }) => topic.id === t.id));
  const only = filled.some((t) => String(t.id) === chosen) ? chosen : "";
  const rows = inOrder(
    cards
      .map(({ card, topic }) => ({ card, topic, text: shortText(card.question) }))
      .filter(
        ({ topic, text, card }) =>
          (!only || String(topic.id) === only) &&
          (!words || `${text} ${topic.title} ${card.answer}`.toLocaleLowerCase().includes(words)),
      ),
    order,
  );
  const sorts = DECK_ORDERS.filter((o) => owned || !o.owned).map((o) => ({
    label: o.label,
    checked: o.id === order,
    onSelect: () => {
      sort(o.id);
      setPage(1);
    },
  }));
  const sortLabel = sorts.find((o) => o.checked)?.label ?? sorts[0]?.label ?? "Sort";
  const narrow = [
    { value: "", label: "All topics" },
    ...filled.map((t) => ({ value: String(t.id), label: t.title })),
  ].map((t) => ({
    label: t.label,
    checked: t.value === only,
    onSelect: () => setChosen(t.value),
  }));
  const filters = [...(filled.length > 1 ? [...narrow, { separator: true }] : []), ...sorts];
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * pageSize;
  return {
    search,
    setSearch,
    words,
    filled,
    only,
    setChosen,
    order,
    rows,
    sortLabel,
    sorts,
    narrow,
    filters,
    totalPages,
    safePage,
    start,
    setPage,
    visibleRows: rows.slice(start, start + pageSize),
  };
}
