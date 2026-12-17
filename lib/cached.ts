"use cache";

import { cacheLife } from "next/cache";
import { getCategories as fetchCategories, getThreads as fetchThreads } from "./api";
import type { Category, ThreadPage, ThreadQuery } from "./types";

export async function getCachedCategories(): Promise<Category[]> {
  cacheLife("minutes");
  return fetchCategories();
}

export async function getCachedThreads(query: ThreadQuery): Promise<ThreadPage> {
  cacheLife("seconds");
  return fetchThreads(query);
}
