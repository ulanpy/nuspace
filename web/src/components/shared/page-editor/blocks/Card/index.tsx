import { type CSSProperties } from "react"
import type { ComponentConfig } from "@puckeditor/core"

import { Section } from "@/components/shared/page-editor/blocks/_shared/section"
import { PageButtonLink } from "@/components/shared/page-editor/blocks/Button"
import {
  buttonArrayField,
  getComponentStyle,
  photoFields,
  resolveRadius,
  styleFields,
  withLayout,
  type ComponentStyleProps,
  type PageButton,
  type PhotoFields,
  type WithLayout,
} from "@/components/shared/page-editor/blocks/_lib"
import { useResolvedFileUrl } from "@/components/shared/page-editor/hooks/use-resolved-file-url"

export type CardProps = WithLayout<
  PhotoFields &
    ComponentStyleProps & {
      title?: string
      subtitle?: string
      description?: string
      badge?: string
      buttons?: PageButton[]
      /** Legacy single-button fields kept readable for older saved Cards. */
      buttonLabel?: string
      buttonHref?: string
    }
>

function cardImageStyle(
  aspectRatio: PhotoFields["aspectRatio"],
  focalPoint: string
): CSSProperties {
  const base: CSSProperties = {
    width: "100%",
    display: "block",
    objectFit: "cover",
    objectPosition: focalPoint || "50% 50%",
  }
  if (!aspectRatio || aspectRatio === "original") {
    return { ...base, height: "auto" }
  }
  return { ...base, aspectRatio }
}

const CardInternal: ComponentConfig<CardProps> = {
  fields: {
    ...photoFields({ limited: true }),
    badge: {
      type: "text",
      label: "Badge",
      placeholder: "Optional label (e.g. Featured, New)",
      contentEditable: true,
    },
    title: {
      type: "text",
      label: "Title",
      contentEditable: true,
    },
    subtitle: {
      type: "text",
      label: "Subtitle / Price / Meta",
      placeholder: "Optional subtitle or price",
      contentEditable: true,
    },
    description: {
      type: "textarea",
      label: "Description",
      contentEditable: true,
    },
    buttons: buttonArrayField({ min: 0, max: 2 }),
    ...styleFields({ backgroundDefault: "transparent" }),
  },
  defaultProps: {
    image: "",
    alt: "",
    aspectRatio: "4/3",
    focalPoint: "50% 50%",
    badge: "",
    title: "Card title",
    subtitle: "",
    description: "Short description for this item.",
    buttons: [],
    layout: {
      padding: "0px",
    },
  },
  render: function CardBlock({
    image,
    alt,
    aspectRatio,
    focalPoint,
    badge,
    title = "Card title",
    subtitle,
    description,
    buttons,
    buttonLabel,
    buttonHref = "#",
    puck,
    ...style
  }) {
    const imageUrl = useResolvedFileUrl(image)
    const cardRadius = resolveRadius(style.radius, "var(--nuspace-radius, 12px)")

    const resolvedButtons: PageButton[] =
      buttons && buttons.length > 0
        ? buttons
        : buttonLabel
          ? [
              {
                label: buttonLabel,
                href: buttonHref,
                variant: "primary",
                size: "small",
                icon: "none",
                iconPosition: "left",
                iconOnly: false,
              },
            ]
          : []

    const cardStyle: CSSProperties = {
      ...getComponentStyle(style),
      borderRadius: cardRadius,
      backgroundColor:
        style.backgroundColor ||
        "color-mix(in srgb, currentColor 2.5%, transparent)",
      border: "1px solid color-mix(in srgb, currentColor 13%, transparent)",
      overflow: "hidden",
      display: "flex",
      flexDirection: "column",
      height: "100%",
    }

    return (
      <Section>
        <div style={cardStyle}>
          {imageUrl ? (
            <img
              src={imageUrl}
              alt={alt || title}
              style={cardImageStyle(aspectRatio, focalPoint)}
            />
          ) : null}

          <div
            style={{
              padding: 22,
              display: "flex",
              flexDirection: "column",
              gap: 8,
              flex: 1,
            }}
          >
            {badge ? (
              <span
                style={{
                  alignSelf: "flex-start",
                  fontSize: 12,
                  fontWeight: 600,
                  letterSpacing: "-0.01em",
                  padding: "3px 9px",
                  borderRadius: 999,
                  backgroundColor:
                    "color-mix(in srgb, var(--nuspace-accent, #1d4ed8) 12%, transparent)",
                  color: "var(--nuspace-accent, #1d4ed8)",
                }}
              >
                {badge}
              </span>
            ) : null}

            <h3
              style={{
                margin: 0,
                fontSize: 18,
                fontWeight: 600,
                letterSpacing: "-0.015em",
                lineHeight: 1.3,
              }}
            >
              {title}
            </h3>

            {subtitle ? (
              <p
                style={{
                  margin: 0,
                  fontSize: 14,
                  fontWeight: 500,
                  opacity: 0.72,
                }}
              >
                {subtitle}
              </p>
            ) : null}

            {description ? (
              <p
                style={{
                  margin: 0,
                  fontSize: 14,
                  lineHeight: 1.6,
                  opacity: 0.85,
                  whiteSpace: "pre-line",
                }}
              >
                {description}
              </p>
            ) : null}

            {resolvedButtons.length > 0 ? (
              <div
                style={{
                  paddingTop: 10,
                  marginTop: "auto",
                  display: "flex",
                  flexWrap: "wrap",
                  gap: 8,
                }}
              >
                {resolvedButtons.map((btn, index) => (
                  <PageButtonLink
                    key={index}
                    button={btn}
                    isEditing={puck.isEditing}
                    className="max-w-full"
                  />
                ))}
              </div>
            ) : null}
          </div>
        </div>
      </Section>
    )
  },
}

export const Card = withLayout(CardInternal)
