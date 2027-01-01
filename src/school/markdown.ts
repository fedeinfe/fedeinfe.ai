import MarkdownIt from "markdown-it";
const md = new MarkdownIt({ html: false, linkify: false });
md.renderer.rules.fence = (tokens, i) => {
  const text = md.utils.escapeHtml(tokens[i].content.trimEnd());
  return '<div class="snippet"><button type="button" class="copy">Copia</button><pre><code>' + text + "</code></pre></div>";
};
// Numbers go on after a block to copy: the style sheet counts by itself and has to know from where.
md.renderer.rules.ordered_list_open = (tokens, i) => `<ol style="counter-reset:step ${Number(tokens[i].attrGet("start") ?? 1) - 1}">`;
md.renderer.rules.table_open = () => '<div class="table-wrap" tabindex="0"><table>';
md.renderer.rules.table_close = () => "</table></div>";
md.renderer.rules.link_open = (tokens, i, options, _env, self) => {
  tokens[i].attrSet("target", "_blank");
  tokens[i].attrSet("rel", "noopener noreferrer");
  return self.renderToken(tokens, i, options);
};
export const renderMarkdown = (text: string) => md.render(text);
