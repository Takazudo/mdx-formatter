import { defineConfig } from "zfb/config";
import { zudoDoc } from "@takazudo/zudo-doc/config";
import { DOC_BASE } from "./src/components/formatter-playground-config";

export default defineConfig({
  ...zudoDoc({
    siteName: "mdx-formatter",
    siteDescription: "AST-based markdown and MDX formatter",
    base: DOC_BASE,
    chromeBindingsModule: "./src/chrome-bindings.tsx",
    siteUrl: "https://mdx-formatter.zudolab.dev",
    githubUrl: "https://github.com/Takazudo/mdx-formatter",
    entryDocSlug: "overview",
    logo: "/img/logo.svg",
    favicon: {
      svg: "/favicon.svg",
      ico: "/favicon.ico",
      png32: "/favicon-32x32.png",
      png16: "/favicon-16x16.png",
    },
    locales: {
      ja: {
        label: "JA",
        dir: "src/content/docs-ja",
      },
    },
    metaTags: {
      description: true,
      keywords: "mdx, md, formatter, markdown, Node.js, Rust",
      ogImage: "/img/social-card.png",
      ogSiteName: true,
      twitterCard: "summary_large_image",
      twitterCreator: "@Takazudo",
    },
    llmsTxt: true,
    cjkFriendly: true,
    sidebarResizer: true,
    sidebarToggle: true,
    tocToggle: true,
    imageEnlarge: true,
    dynamicPageTransition: true,
    docHistory: true,
    docSources: [
      {
        id: "claude",
        title: "Claude Code",
        mappings: [
          {
            id: "skills",
            root: "../.claude/skills",
            include: ["l-b4push/SKILL.md", "l-design-system/SKILL.md"],
            to: "skills",
            format: "skill",
          },
        ],
      },
    ],
    defaultLocaleOnlyPrefixes: ["/docs/claude/"],
    footer: {
      links: [
        {
          title: "Docs",
          items: [
            { label: "Overview", href: "/docs/overview" },
            { label: "Formatting", href: "/docs/formatting" },
            { label: "Options", href: "/docs/options" },
          ],
        },
        {
          title: "Links",
          items: [
            { label: "GitHub", href: "https://github.com/Takazudo/mdx-formatter" },
            { label: "npm", href: "https://www.npmjs.com/package/@takazudo/mdx-formatter" },
          ],
        },
        {
          title: "More",
          items: [
            { label: "Takazudo Modular", href: "https://takazudomodular.com/" },
            { label: "zudo-paper", href: "https://takazudomodular.com/pj/zpaper/" },
          ],
        },
      ],
      copyright:
        'Copyright &copy; 2026 Takazudo. Built with <a href="https://zudo-doc.zudolab.dev/">zudo-doc</a>.',
    },
    headerNav: [
      {
        label: "Overview",
        path: "/docs/overview",
        categoryMatch: "overview",
      },
      {
        label: "Playground",
        path: "/docs/playground",
        categoryMatch: "playground",
      },
      {
        label: "Formatting",
        path: "/docs/formatting",
        categoryMatch: "formatting",
      },
      {
        label: "Options",
        path: "/docs/options",
        categoryMatch: "options",
      },
      {
        label: "Architecture",
        path: "/docs/architecture",
        categoryMatch: "architecture",
      },
      {
        label: "Changelog",
        path: "/docs/changelog",
        categoryMatch: "changelog",
      },
      {
        label: "Claude",
        path: "/docs/claude",
        categoryMatch: "claude",
      },
    ],
    headerRightItems: [
      {
        type: "component",
        component: "github-link",
      },
      {
        type: "component",
        component: "theme-toggle",
      },
      {
        type: "component",
        component: "search",
      },
      {
        type: "component",
        component: "language-switcher",
      },
    ],
  }),
});
