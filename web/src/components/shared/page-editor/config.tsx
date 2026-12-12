import type { CSSProperties } from "react"
import type { Config, CustomField } from "@puckeditor/core"

import {
  ColorField,
  contrastColor,
  optionsField,
  rootContentWidthOptions,
  rootFontOptions,
  rootRadiusOptions,
} from "./blocks/_lib"
import { Accordion, type AccordionProps } from "./blocks/Accordion"
import { Button, type ButtonProps } from "./blocks/Button"
import { Callout, type CalloutProps } from "./blocks/Callout"
import { Card, type CardProps } from "./blocks/Card"
import { CodeBlock, type CodeBlockProps } from "./blocks/CodeBlock"
import { Divider, type DividerProps } from "./blocks/Divider"
import { Flex, type FlexProps } from "./blocks/Flex"
import { Grid, type GridProps } from "./blocks/Grid"
import { Heading, type HeadingProps } from "./blocks/Heading"
import { Hero, type HeroProps } from "./blocks/Hero"
import { Image, type ImageProps } from "./blocks/Image"
import { LinkTree, type LinkTreeProps } from "./blocks/LinkTree"
import { RichText, type RichTextProps } from "./blocks/RichText"
import { Space, type SpaceProps } from "./blocks/Space"
import { Stats, type StatsProps } from "./blocks/Stats"
import { Table, type TableProps } from "./blocks/Table"
import { Text, type TextProps } from "./blocks/Text"
import { Video, type VideoProps } from "./blocks/Video"

type PageComponents = {
  Accordion: AccordionProps
  Button: ButtonProps
  Callout: CalloutProps
  Card: CardProps
  CodeBlock: CodeBlockProps
  Divider: DividerProps
  Flex: FlexProps
  Grid: GridProps
  Heading: HeadingProps
  Hero: HeroProps
  Image: ImageProps
  LinkTree: LinkTreeProps
  RichText: RichTextProps
  Space: SpaceProps
  Stats: StatsProps
  Table: TableProps
  Text: TextProps
  Video: VideoProps
}

type PageRootProps = {
  backgroundColor?: string
  /**
   * Global text color used ONLY by the Typography blocks (Heading, Text,
   * RichText) when they don't set their own. Buttons and other accents pick
   * their own contrast color instead.
   */
  textColor?: string
  /**
   * Brand color ("Main color") used by controls that have no explicit color of
   * their own: primary buttons, icon badges and similar accents.
   */
  accentColor?: string
  fontFamily?: string
  /** A "12px"-style value. Empty means fall back to the default radius. */
  borderRadius?: string
  /** Responsive desktop max-width for all page sections; mobile always fills 100%. */
  contentWidth?: string
  /** Renders an informational note at the top of the root fields. */
  note?: string
}

type PageCategories = "layout" | "typography" | "actions" | "media" | "other"

export type PageEditorConfig = Config<
  PageComponents,
  PageRootProps,
  PageCategories
>

function rootColorField(
  label: string
): CustomField<string | undefined> & { allowReset: boolean } {
  return { type: "custom", label, render: ColorField, allowReset: false }
}

export const pageEditorConfig: PageEditorConfig = {
  components: {
    Accordion: Accordion,
    Button: Button,
    Callout: Callout,
    Card: Card,
    CodeBlock: CodeBlock,
    Divider: Divider,
    Flex: Flex,
    Grid: Grid,
    Heading: Heading,
    Hero: Hero,
    Image: Image,
    LinkTree: LinkTree,
    RichText: RichText,
    Space: Space,
    Stats: Stats,
    Table: Table,
    Text: Text,
    Video: Video,
  },
  categories: {
    layout: {
      components: ["Grid", "Flex", "Space", "Divider"],
      title: "Layout",
    },
    typography: {
      components: ["Heading", "Text", "RichText", "Callout", "CodeBlock"],
      title: "Typography",
    },
    actions: { components: ["Button", "Hero", "LinkTree"], title: "Actions" },
    media: { components: ["Image", "Video"], title: "Media" },
    other: { components: ["Card", "Stats", "Accordion", "Table"], title: "Other" },
  },
  root: {
    fields: {
      backgroundColor: rootColorField("Page background color"),
      note: {
        type: "custom",
        render: () => (
          <p
            style={{
              fontSize: 12,
              lineHeight: 1.45,
              color: "var(--puck-color-text-secondary)",
              margin: "0 0 4px",
            }}
          >
            The settings below will apply to all blocks on the page with default
            styles and new ones.
          </p>
        ),
      },
      textColor: rootColorField("Text color"),
      accentColor: rootColorField("Main color"),
      fontFamily: optionsField<PageRootProps["fontFamily"]>(
        "Default font",
        rootFontOptions
      ),
      borderRadius: optionsField<PageRootProps["borderRadius"]>(
        "Border radius",
        rootRadiusOptions
      ),
      contentWidth: optionsField<PageRootProps["contentWidth"]>(
        "Page width",
        rootContentWidthOptions
      ),
    },
    defaultProps: {
      backgroundColor: "#ffffff",
      textColor: "",
      accentColor: "#1d4ed8",
      fontFamily: "Inter",
      borderRadius: "12px",
      contentWidth: "1280px",
    },
    render: ({
      backgroundColor,
      textColor,
      accentColor,
      fontFamily,
      borderRadius,
      contentWidth,
      children,
    }) => {
      const radius = borderRadius || "12px"
      const maxWidth = contentWidth || "1280px"
      const bg = backgroundColor || "#ffffff"
      const accent = accentColor || "#1d4ed8"
      const text = textColor || contrastColor(bg)
      const pageText = contrastColor(bg)
      const style: CSSProperties = {
        minHeight: "100vh",
        backgroundColor: bg,
        color: text,
        fontFamily: fontFamily || undefined,
        ["--nuspace-radius" as string]: radius,
        ["--nuspace-max-width" as string]: maxWidth,
        ["--nuspace-text" as string]: text,
        ["--nuspace-page-text" as string]: pageText,
        ["--nuspace-accent" as string]: accent,
        ["--nuspace-accent-foreground" as string]: contrastColor(accent),
      }
      return <div style={style}>{children}</div>
    },
  },
}
