import type { APIRoute } from "astro";
import { docs, pageBody, type DocPage } from "../lib/docs";

export async function getStaticPaths() {
  const model = await docs();
  return model.pages.map((page) => ({
    params: { path: page.path },
    props: { page },
  }));
}

export const GET: APIRoute = ({ props }) => {
  const { page } = props as { page: DocPage };
  const body = pageBody(page.entry);
  const markdown = [`# ${page.title}`, page.summary ? `> ${page.summary}` : "", body.source.trim()].filter(Boolean).join("\n\n");
  return new Response(`${markdown}\n`, {
    headers: { "content-type": "text/markdown; charset=utf-8" },
  });
};
