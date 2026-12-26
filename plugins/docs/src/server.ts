/** Optional host integration for text exports. Run inside the server request. */
export async function documentationResponse(
  request: Request,
  baseUrl: string,
  locale: string,
): Promise<Response | undefined> {
  const { pathname, origin } = new URL(request.url);
  if (!pathname.startsWith(baseUrl + "/")) return;
  if (request.method !== "GET" && request.method !== "HEAD") return;

  const name = pathname.slice(baseUrl.length + 1);
  const llms = name === "llms.txt" || name === "llms-full.txt";
  if (!llms && !name.endsWith(".md")) return;
  let path: string;
  try {
    path = decodeURIComponent(name.slice(0, -3));
  } catch {
    return new Response(null, { status: 400 });
  }
  const { docsLlms, docsMarkdown } = await import("./public/markdown");
  const response = llms
    ? await docsLlms({ full: name === "llms-full.txt", locale, origin })
    : await docsMarkdown({
        locale,
        origin,
        path: path === "index" ? "" : path,
      });
  return request.method === "HEAD" ? new Response(null, response) : response;
}
