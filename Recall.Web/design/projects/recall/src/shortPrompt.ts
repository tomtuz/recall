/** A question of a line or two, without lists, code or pictures: it is written larger, by itself
 *  in the middle of its card. */
export const isShortPrompt = (question = "") =>
  question !== "" && question.length <= 110 && !/[\n`]|!\[|^[-*>#] /.test(question);
