// The server's reasons in words for the page.
import { ApiError } from "./api.ts";

export function failure(error: unknown, fallback = "Something went wrong. Try again.") {
  if (error instanceof ApiError) {
    if (error.message && !error.message.startsWith("Request failed")) return error.message;
    if (error.status === 401) return "Your session expired. Please log in again.";
    if (error.status === 403) return "You do not have permission to do that.";
    if (error.status === 404) return "That item was not found or is private.";
    if (error.status === 413) return "The request is too large.";
    if (error.status === 429) return "Too many requests. Please wait a moment and try again.";
  }
  return fallback;
}
