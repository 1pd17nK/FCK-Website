import type { Theme } from "vitepress";
import DefaultTheme from "vitepress/theme";

import DownloadRedirect from "./components/DownloadRedirect.vue";
import "./custom.css";

export default {
  extends: DefaultTheme,
  enhanceApp({ app }) {
    app.component("DownloadRedirect", DownloadRedirect);
  },
} satisfies Theme;
