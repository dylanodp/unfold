/** Prints `article` on its own: a copy at the top of the page, everything else hidden. */
export function printArticle(article: HTMLElement | null, title: string) {
  if (!article) return;
  const copy = document.createElement("div");
  copy.id = "print-root";
  copy.className = "doc";
  copy.innerHTML = article.innerHTML;
  document.body.append(copy);
  const previousTitle = document.title;
  // Browsers name the saved PDF after the page title.
  document.title = title;
  const cleanup = () => {
    copy.remove();
    document.title = previousTitle;
    window.removeEventListener("afterprint", cleanup);
  };
  window.addEventListener("afterprint", cleanup);
  window.print();
}
