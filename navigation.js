import { loadingLayout } from "./src/components/loading-layout.js";
import * as icons from "lucide";
import { sidebarMarkup } from "./src/components/sidebar-template.js";

function inlineIcons(html) {
  return html.replace(/<i data-lucide="([^"]+)" class="icon"><\/i>/g, (_, key) => {
    const name = key.replace(/(^|-)(\w)/g, (_, dash, letter) => letter.toUpperCase());
    const shapes = icons[name].map(([tag, attrs]) => {
      const props = Object.entries(attrs).map(([k,v]) => k + '="' + v + '"').join(" ");
      return '<' + tag + ' ' + props + '/>';
    }).join("");
    return '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + shapes + '</svg>';
  });
}

export const navigation = {
  name: "initial-navigation",
  transformIndexHtml: {
    order: "pre",
    handler(html, context) {
      if (!html.includes('id="sidebar"')) return html;
      const page = context.filename.split(/[\\/]/).pop().replace(/\.html$/, "");
      const sidebar = inlineIcons(sidebarMarkup(page === "expense-form" ? "expenses" : page));
      const menu = inlineIcons('<button class="icon-btn menu-btn" type="button" data-menu-toggle aria-label="Open navigation"><i data-lucide="menu" class="icon"></i></button>');
      return html
        .replace('<main class="page-content">', '<main class="page-content" aria-busy="true" inert>')
        .replace('</main>', '</main>' + loadingLayout(page))
        .replace('id="topbar"></header>', 'id="topbar">' + menu + '<span class="skeleton topbar-placeholder"></span></header>')
        .replace('</aside>', sidebar + '</aside>' + 
        '<div id="sidebar-overlay" class="sidebar-overlay"></div>' +
        `<script>
          function showNavigation(open) {
            document.body.classList.toggle("sidebar-open", open);
            document.getElementById("sidebar-overlay").classList.toggle("is-visible", open);
          }
          document.addEventListener("click", function(event) {
            if (event.target.closest("[data-menu-toggle]")) showNavigation(true);
            if (event.target.closest("[data-sidebar-close], #sidebar-overlay")) showNavigation(false);
          });
          document.addEventListener("keydown", function(event) {
            if (event.key === "Escape") showNavigation(false);
          });
        </script>`);
    }
  }
};
