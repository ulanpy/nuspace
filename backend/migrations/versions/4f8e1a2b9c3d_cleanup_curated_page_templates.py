"""Clean up curated Page templates: revert default font to Inter and generalize placeholder copy.

Updates `page_templates.page_content` for `about-page`, `cv-resume`, `portfolio`,
`link-hub`, `blog`, `marketplace`, and `wiki`:
- Sets `root.props.fontFamily` to `"Inter"` for all curated templates except `blog` (kept on `"Lora"`).
- Replaces specific personal, club, room, university, and project names with generic placeholders.

Revision ID: 4f8e1a2b9c3d
Revises: 2a9f6b3c8d17
Create Date: 2026-12-12 06:00:00.000000
"""

import json
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "4f8e1a2b9c3d"
down_revision: str | None = "2a9f6b3c8d17"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_DEFAULT_ROOT_PROPS = {
    "backgroundColor": "#ffffff",
    "textColor": "",
    "accentColor": "#1d4ed8",
    "fontFamily": "Inter",
    "borderRadius": "12px",
    "contentWidth": "960px",
}


def _doc(content: list[dict], *, root_overrides: dict | None = None) -> dict:
    root_props = {**_DEFAULT_ROOT_PROPS, **(root_overrides or {})}
    return {
        "root": {"props": root_props},
        "zones": {},
        "content": content,
    }


def _heading(
    bid: str,
    text: str,
    *,
    level: str = "2",
    size: int = 18,
    align: str = "left",
    padding: str = "8px",
) -> dict:
    return {
        "type": "Heading",
        "props": {
            "id": bid,
            "text": text,
            "level": level,
            "size": size,
            "align": align,
            "layout": {
                "grow": False,
                "padding": padding,
                "spanCol": 1,
                "spanRow": 1,
                "paddingX": "16px",
            },
        },
    }


def _text(bid: str, text: str, *, size: int = 16, align: str = "left") -> dict:
    return {
        "type": "Text",
        "props": {
            "id": bid,
            "text": text,
            "size": size,
            "align": align,
            "maxWidth": "",
            "layout": {
                "grow": False,
                "padding": "0px",
                "spanCol": 1,
                "spanRow": 1,
                "paddingX": "16px",
            },
        },
    }


def _richtext(bid: str, html: str, *, size: int = 16) -> dict:
    return {
        "type": "RichText",
        "props": {
            "id": bid,
            "richtext": html,
            "size": size,
            "layout": {
                "grow": False,
                "padding": "0px",
                "spanCol": 1,
                "spanRow": 1,
                "paddingX": "16px",
            },
        },
    }


def _space(bid: str, size: str = "32px", direction: str = "vertical") -> dict:
    return {
        "type": "Space",
        "props": {"id": bid, "size": size, "direction": direction},
    }


def _divider(bid: str, *, width: str = "full", align: str = "center") -> dict:
    return {
        "type": "Divider",
        "props": {
            "id": bid,
            "thickness": "1px",
            "width": width,
            "align": align,
            "color": "",
            "layout": {
                "grow": False,
                "padding": "8px",
                "spanCol": 1,
                "spanRow": 1,
                "paddingX": "16px",
            },
        },
    }


def _hero(
    bid: str,
    title: str,
    description_html: str,
    *,
    buttons: list[dict],
    align: str = "left",
    padding: str = "40px",
) -> dict:
    return {
        "type": "Hero",
        "props": {
            "id": bid,
            "title": title,
            "description": description_html,
            "fontSize": 18,
            "align": align,
            "verticalAlign": "center",
            "buttons": buttons,
            "image": {
                "url": "",
                "alt": "",
                "mode": "inline",
                "placement": "right",
                "aspectRatio": "original",
            },
            "verticalGap": "20px",
            "horizontalGap": "24px",
            "layout": {"padding": padding, "paddingX": "16px"},
        },
    }


def _btn(
    label: str,
    *,
    href: str = "#",
    variant: str = "primary",
    icon: str = "none",
    size: str = "large",
) -> dict:
    return {
        "label": label,
        "description": "",
        "href": href,
        "variant": variant,
        "size": size,
        "icon": icon,
        "iconPosition": "left",
        "iconOnly": False,
    }


def _card(
    bid: str,
    title: str,
    description: str,
    *,
    subtitle: str = "",
    badge: str = "",
    buttons: list[dict] | None = None,
) -> dict:
    return {
        "type": "Card",
        "props": {
            "id": bid,
            "image": "",
            "alt": "",
            "aspectRatio": "4/3",
            "focalPoint": "50% 50%",
            "badge": badge,
            "title": title,
            "subtitle": subtitle,
            "description": description,
            "buttons": buttons or [],
            "layout": {
                "grow": False,
                "padding": "0px",
                "spanCol": 1,
                "spanRow": 1,
                "paddingX": "16px",
            },
        },
    }


def _grid(bid: str, items: list[dict], *, columns: int = 3, gap: int = 24) -> dict:
    return {
        "type": "Grid",
        "props": {
            "id": bid,
            "numColumns": columns,
            "gap": gap,
            "items": items,
            "layout": {
                "grow": False,
                "padding": "0px",
                "spanCol": 1,
                "spanRow": 1,
                "paddingX": "16px",
            },
        },
    }


def _callout(
    bid: str,
    title: str,
    text: str,
    *,
    tone: str = "subtle",
    icon: str = "none",
) -> dict:
    return {
        "type": "Callout",
        "props": {
            "id": bid,
            "title": title,
            "text": text,
            "tone": tone,
            "icon": icon,
            "layout": {
                "grow": False,
                "padding": "8px",
                "spanCol": 1,
                "spanRow": 1,
                "paddingX": "16px",
            },
        },
    }


def _accordion(bid: str, items: list[dict[str, str]]) -> dict:
    return {
        "type": "Accordion",
        "props": {
            "id": bid,
            "items": items,
            "layout": {
                "grow": False,
                "padding": "8px",
                "spanCol": 1,
                "spanRow": 1,
                "paddingX": "16px",
            },
        },
    }


def _linktree(bid: str, buttons: list[dict]) -> dict:
    return {
        "type": "LinkTree",
        "props": {
            "id": bid,
            "buttons": buttons,
            "verticalGap": "12px",
            "layout": {"padding": "16px", "paddingX": "16px"},
        },
    }


def _stats(bid: str, items: list[dict[str, str]]) -> dict:
    return {
        "type": "Stats",
        "props": {
            "id": bid,
            "items": items,
            "align": "center",
            "layout": {
                "grow": False,
                "padding": "0px",
                "spanCol": 1,
                "spanRow": 1,
                "paddingX": "16px",
            },
        },
    }


TEMPLATE_CONTENT_BY_SLUG: dict[str, dict] = {
    "about-page": _doc(
        [
            _space("Space-about-top", "32px"),
            _hero(
                "Hero-about-1",
                "Your Organization",
                "<p>Share what your group, club, or initiative does, who it is for, "
                "and how people can get involved.</p>",
                buttons=[
                    _btn("Join us", icon="Users"),
                    _btn("Upcoming events", variant="secondary", icon="Calendar"),
                ],
            ),
            _space("Space-about-1", "32px"),
            _stats(
                "Stats-about-1",
                [
                    {"title": "Active members", "description": "100+"},
                    {"title": "Events hosted", "description": "12+"},
                ],
            ),
            _space("Space-about-2", "48px"),
            _heading("Heading-about-1", "What we do"),
            _space("Space-about-3", "12px"),
            _grid(
                "Grid-about-1",
                [
                    _card(
                        "Card-about-1",
                        "Weekly Meetups",
                        "Regular sessions every week to collaborate, share progress, "
                        "and welcome newcomers.",
                        badge="Weekly",
                        buttons=[
                            _btn(
                                "View schedule",
                                variant="secondary",
                                size="small",
                                icon="Clock",
                            ),
                        ],
                    ),
                    _card(
                        "Card-about-2",
                        "Flagship Event",
                        "Our main annual event open to participants from all backgrounds "
                        "and experience levels.",
                        badge="Flagship",
                        buttons=[
                            _btn(
                                "Event details",
                                variant="secondary",
                                size="small",
                                icon="Award",
                            ),
                        ],
                    ),
                    _card(
                        "Card-about-3",
                        "Shared Resources",
                        "Guides, templates, and shared tools available to members "
                        "throughout the year.",
                        badge="Resources",
                        buttons=[
                            _btn(
                                "Browse resources",
                                variant="secondary",
                                size="small",
                                icon="Cpu",
                            ),
                        ],
                    ),
                ],
                columns=3,
            ),
            _space("Space-about-4", "40px"),
            _divider("Divider-about-1"),
            _space("Space-about-5", "24px"),
            _heading("Heading-about-2", "Frequently asked questions"),
            _space("Space-about-6", "8px"),
            _accordion(
                "Accordion-about-1",
                [
                    {
                        "question": "Do I need prior experience to join?",
                        "answer": (
                            "No prior experience is required. New members can start with "
                            "our introductory sessions and onboarding guide."
                        ),
                    },
                    {
                        "question": "When do applications open?",
                        "answer": (
                            "Applications open at the start of each term, or you can "
                            "reach out anytime using the contact details below."
                        ),
                    },
                ],
            ),
            _space("Space-about-7", "24px"),
            _callout(
                "Callout-about-1",
                "Questions or collaborations?",
                "Write to contact@example.com or stop by during our open hours.",
                tone="emphasis",
                icon="Mail",
            ),
            _space("Space-about-bottom", "64px"),
        ],
        root_overrides={
            "fontFamily": "Inter",
            "contentWidth": "960px",
            "accentColor": "#1d4ed8",
        },
    ),
    "cv-resume": _doc(
        [
            _space("Space-cv-top", "48px"),
            _heading("Heading-cv-1", "John Doe", level="1", size=20),
            _space("Space-cv-1", "8px"),
            _text(
                "Text-cv-1",
                "Your Role or Major · Key Focus Area · john.doe@example.com",
            ),
            _space("Space-cv-2", "20px"),
            _callout(
                "Callout-cv-1",
                "Availability",
                "Graduating 2027 · Open to full-time roles, internships, and collaborations.",
                tone="subtle",
                icon="Calendar",
            ),
            _space("Space-cv-3", "28px"),
            _divider("Divider-cv-1"),
            _space("Space-cv-4", "24px"),
            _heading("Heading-cv-2", "Experience"),
            _space("Space-cv-5", "12px"),
            _richtext(
                "RichText-cv-1",
                "<h3>Role Title — Company or Lab Name</h3>"
                "<p><em>Month YYYY – Month YYYY</em></p>"
                "<ul><li>Highlight a key project, deliverable, or measurable impact "
                "from this role.</li>"
                "<li>Describe tools, methods, or collaboration outcomes in one "
                "concise bullet.</li></ul>"
                "<h3>Previous Role — Organization Name</h3>"
                "<p><em>Month YYYY – Present</em></p>"
                "<ul><li>Summarize responsibilities, leadership, or mentoring "
                "experience here.</li></ul>",
            ),
            _space("Space-cv-6", "28px"),
            _divider("Divider-cv-2"),
            _space("Space-cv-7", "24px"),
            _heading("Heading-cv-3", "Education & Skills"),
            _space("Space-cv-8", "12px"),
            _richtext(
                "RichText-cv-2",
                "<h3>Your University or Institution</h3>"
                "<p>Degree Program · Graduation Year</p>"
                "<p><strong>Skills:</strong> Skill One, Skill Two, Skill Three<br/>"
                "<strong>Tools:</strong> Tool One, Tool Two, Tool Three</p>",
            ),
            _space("Space-cv-9", "28px"),
            _divider("Divider-cv-3"),
            _space("Space-cv-10", "24px"),
            _heading("Heading-cv-4", "Links"),
            _space("Space-cv-11", "8px"),
            _linktree(
                "LinkTree-cv-1",
                [
                    _btn("GitHub", icon="GitHub"),
                    _btn("LinkedIn", variant="secondary", icon="LinkedIn"),
                    _btn(
                        "Email",
                        href="mailto:john.doe@example.com",
                        variant="secondary",
                        icon="Mail",
                    ),
                ],
            ),
            _space("Space-cv-bottom", "64px"),
        ],
        root_overrides={
            "fontFamily": "Inter",
            "contentWidth": "768px",
            "accentColor": "#0f172a",
            "borderRadius": "8px",
        },
    ),
    "portfolio": _doc(
        [
            _space("Space-port-top", "36px"),
            _hero(
                "Hero-port-1",
                "Selected Work",
                "<p>A short introduction about who you are, what you build, "
                "and the kind of work you enjoy.</p>",
                buttons=[
                    _btn("GitHub Profile", icon="GitHub"),
                    _btn("Get in touch", variant="secondary", icon="Mail"),
                ],
            ),
            _space("Space-port-1", "36px"),
            _heading("Heading-port-1", "Projects"),
            _space("Space-port-2", "16px"),
            _grid(
                "Grid-port-1",
                [
                    _card(
                        "Card-port-1",
                        "Project One",
                        "Brief summary of the problem this project solves and what "
                        "makes it notable.",
                        subtitle="Category · Tools Used",
                        badge="Featured",
                        buttons=[
                            _btn("Live Demo", size="small", icon="Globe"),
                            _btn(
                                "Source",
                                variant="secondary",
                                size="small",
                                icon="GitHub",
                            ),
                        ],
                    ),
                    _card(
                        "Card-port-2",
                        "Project Two",
                        "Describe the main features, architecture, or outcome of your "
                        "second project.",
                        subtitle="Category · Tools Used",
                        badge="Open Source",
                        buttons=[
                            _btn("Explore", size="small", icon="Globe"),
                            _btn(
                                "Source",
                                variant="secondary",
                                size="small",
                                icon="GitHub",
                            ),
                        ],
                    ),
                    _card(
                        "Card-port-3",
                        "Project Three",
                        "Highlight a design, research demo, or tool you built and link "
                        "to a live preview.",
                        subtitle="Category · Tools Used",
                        buttons=[
                            _btn("Open App", size="small", icon="Rocket"),
                        ],
                    ),
                    _card(
                        "Card-port-4",
                        "Project Four",
                        "Add a case study, writeup, or experiment with a link to learn more.",
                        subtitle="Category · Tools Used",
                        buttons=[
                            _btn(
                                "Read Writeup",
                                variant="secondary",
                                size="small",
                                icon="Book",
                            ),
                        ],
                    ),
                ],
                columns=2,
            ),
            _space("Space-port-3", "40px"),
            _divider("Divider-port-1"),
            _space("Space-port-4", "24px"),
            _heading("Heading-port-2", "Elsewhere"),
            _space("Space-port-5", "8px"),
            _linktree(
                "LinkTree-port-1",
                [
                    _btn("Resume / CV", icon="Globe"),
                    _btn("Telegram", variant="secondary", icon="Telegram"),
                ],
            ),
            _space("Space-port-bottom", "64px"),
        ],
        root_overrides={
            "fontFamily": "Inter",
            "contentWidth": "960px",
            "accentColor": "#0f766e",
        },
    ),
    "link-hub": _doc(
        [
            _space("Space-lh-top", "56px"),
            _heading("Heading-lh-1", "@johndoe", level="1", size=20, align="center"),
            _space("Space-lh-1", "8px"),
            _text(
                "Text-lh-1",
                "Projects, channels, and key resources — all in one place.",
                align="center",
            ),
            _space("Space-lh-2", "24px"),
            _linktree(
                "LinkTree-lh-1",
                [
                    _btn("Main Website", icon="Globe"),
                    _btn("Telegram Channel", variant="secondary", icon="Telegram"),
                    _btn("Instagram", variant="secondary", icon="Instagram"),
                    _btn("GitHub", variant="secondary", icon="GitHub"),
                    _btn("YouTube", variant="secondary", icon="YouTube"),
                ],
            ),
            _space("Space-lh-3", "28px"),
            _divider("Divider-lh-1", width="half", align="center"),
            _space("Space-lh-4", "24px"),
            _callout(
                "Callout-lh-1",
                "Latest update",
                "Share your pinned announcement, registration link, or office hours here.",
                tone="outlined",
                icon="Megaphone",
            ),
            _space("Space-lh-bottom", "64px"),
        ],
        root_overrides={
            "backgroundColor": "#f8fafc",
            "fontFamily": "Inter",
            "contentWidth": "640px",
            "accentColor": "#1d4ed8",
            "borderRadius": "16px",
        },
    ),
    "blog": _doc(
        [
            _space("Space-blog-top", "48px"),
            _heading(
                "Heading-blog-1",
                "Your Post Title Goes Here",
                level="1",
                size=20,
            ),
            _space("Space-blog-1", "8px"),
            _text(
                "Text-blog-1",
                "By John Doe · Month DD, YYYY · 5 min read",
            ),
            _space("Space-blog-2", "24px"),
            _divider("Divider-blog-1"),
            _space("Space-blog-3", "24px"),
            _callout(
                "Callout-blog-1",
                "Summary",
                "Distill your core insight in two clear sentences before diving into detail.",
                tone="subtle",
                icon="Book",
            ),
            _space("Space-blog-4", "24px"),
            _richtext(
                "RichText-blog-1",
                "<h2>Introduction</h2>"
                "<p>Set the context for the problem or story. Explain who ran into this and "
                "why existing tools fell short.</p>"
                "<h2>Key Decisions</h2>"
                "<p>Walk through the core trade-offs, experiments, or lessons learned. "
                "Keep paragraphs crisp and scannable.</p>"
                "<ul><li>First key observation or takeaway from your work.</li>"
                "<li>Second decision that shaped the outcome.</li>"
                "<li>Third lesson you would carry into the next project.</li></ul>"
                "<h2>What's Next</h2>"
                "<p>Wrap up with open questions, credits, or links for curious readers.</p>",
            ),
            _space("Space-blog-5", "36px"),
            _divider("Divider-blog-2"),
            _space("Space-blog-6", "24px"),
            _heading("Heading-blog-2", "More Posts", level="3", size=16),
            _space("Space-blog-7", "12px"),
            _grid(
                "Grid-blog-1",
                [
                    _card(
                        "Card-blog-1",
                        "Related Post One",
                        "A short teaser describing what readers will learn in this article.",
                        subtitle="Month YYYY",
                        buttons=[
                            _btn("Read post", variant="secondary", size="small"),
                        ],
                    ),
                    _card(
                        "Card-blog-2",
                        "Related Post Two",
                        "Another featured essay, update, or guide from your archive.",
                        subtitle="Month YYYY",
                        buttons=[
                            _btn("Read post", variant="secondary", size="small"),
                        ],
                    ),
                ],
                columns=2,
            ),
            _space("Space-blog-bottom", "64px"),
        ],
        root_overrides={
            "fontFamily": "Lora",
            "contentWidth": "768px",
            "accentColor": "#1e293b",
            "borderRadius": "8px",
        },
    ),
    "marketplace": _doc(
        [
            _space("Space-mkt-top", "32px"),
            _hero(
                "Hero-mkt-1",
                "Featured Collection",
                "<p>Showcase items, merch, tickets, or services with clear pricing "
                "and ordering details.</p>",
                buttons=[
                    _btn("Place an order", icon="ShoppingBag"),
                    _btn("Details & sizing", variant="secondary", icon="Store"),
                ],
            ),
            _space("Space-mkt-1", "16px"),
            _callout(
                "Callout-mkt-1",
                "Pickup Schedule",
                "Add pickup hours, delivery dates, or order deadlines here.",
                tone="warning",
                icon="Clock",
            ),
            _space("Space-mkt-2", "36px"),
            _heading("Heading-mkt-1", "Available Items"),
            _space("Space-mkt-3", "16px"),
            _grid(
                "Grid-mkt-1",
                [
                    _card(
                        "Card-mkt-1",
                        "Item One",
                        "Describe key specs, materials, sizing, or what is included.",
                        subtitle="Price",
                        badge="In Stock",
                        buttons=[
                            _btn(
                                "Order item",
                                size="small",
                                icon="ShoppingBag",
                            ),
                        ],
                    ),
                    _card(
                        "Card-mkt-2",
                        "Item Two",
                        "Highlight dimensions, condition, or customization options.",
                        subtitle="Price",
                        badge="Popular",
                        buttons=[
                            _btn(
                                "Order item",
                                size="small",
                                icon="ShoppingBag",
                            ),
                        ],
                    ),
                    _card(
                        "Card-mkt-3",
                        "Item Three",
                        "Share bundle contents, availability, or special notes.",
                        subtitle="Price",
                        badge="Limited",
                        buttons=[
                            _btn(
                                "Order item",
                                variant="secondary",
                                size="small",
                                icon="ShoppingBag",
                            ),
                        ],
                    ),
                ],
                columns=3,
            ),
            _space("Space-mkt-4", "40px"),
            _divider("Divider-mkt-1"),
            _space("Space-mkt-5", "24px"),
            _heading("Heading-mkt-2", "Ordering FAQ"),
            _space("Space-mkt-6", "8px"),
            _accordion(
                "Accordion-mkt-1",
                [
                    {
                        "question": "How do I pay?",
                        "answer": "List accepted payment methods and when payment is collected.",
                    },
                    {
                        "question": "Can I exchange sizes?",
                        "answer": "Explain your return, exchange, or cancellation policy.",
                    },
                    {
                        "question": "How do pickup and delivery work?",
                        "answer": "Share pickup location details or shipping options here.",
                    },
                ],
            ),
            _space("Space-mkt-bottom", "64px"),
        ],
        root_overrides={
            "fontFamily": "Inter",
            "contentWidth": "1280px",
            "accentColor": "#1d4ed8",
        },
    ),
    "wiki": _doc(
        [
            _space("Space-wiki-top", "40px"),
            _heading(
                "Heading-wiki-1",
                "Member Onboarding & Resource Guide",
                level="1",
                size=20,
            ),
            _space("Space-wiki-1", "8px"),
            _text(
                "Text-wiki-1",
                "Maintained by Your Team · Last updated Month YYYY",
            ),
            _space("Space-wiki-2", "20px"),
            _callout(
                "Callout-wiki-1",
                "Start here",
                "Covers onboarding steps, key channels, and core workflows in one place.",
                tone="emphasis",
                icon="Book",
            ),
            _space("Space-wiki-3", "28px"),
            _grid(
                "Grid-wiki-1",
                [
                    _card(
                        "Card-wiki-1",
                        "Getting Access",
                        "Request permissions and join the main team channels.",
                        buttons=[
                            _btn("Access checklist", variant="secondary", size="small"),
                        ],
                    ),
                    _card(
                        "Card-wiki-2",
                        "Tools & Repositories",
                        "Clone starter templates and configure local environments.",
                        buttons=[
                            _btn(
                                "Repositories",
                                variant="secondary",
                                size="small",
                                icon="GitHub",
                            ),
                        ],
                    ),
                    _card(
                        "Card-wiki-3",
                        "Policies & Guidelines",
                        "Key guidelines, shared resource rules, and team conventions.",
                        buttons=[
                            _btn("Read handbook", variant="secondary", size="small"),
                        ],
                    ),
                ],
                columns=3,
            ),
            _space("Space-wiki-4", "36px"),
            _divider("Divider-wiki-1"),
            _space("Space-wiki-5", "24px"),
            _richtext(
                "RichText-wiki-1",
                "<h2>Core Procedures</h2>"
                "<p>Document step-by-step instructions here so everyone can find "
                "answers quickly.</p>"
                "<h3>Procedure One</h3>"
                "<p>Outline the steps, owners, and expected turnaround time for a "
                "common workflow.</p>"
                "<h3>Procedure Two</h3>"
                "<p>Include links to forms, checklists, or approval steps people "
                "frequently need.</p>",
            ),
            _space("Space-wiki-6", "32px"),
            _divider("Divider-wiki-2"),
            _space("Space-wiki-7", "24px"),
            _heading("Heading-wiki-2", "Quick Reference FAQ"),
            _space("Space-wiki-8", "8px"),
            _accordion(
                "Accordion-wiki-1",
                [
                    {
                        "question": "Who should I contact for access?",
                        "answer": (
                            "Reach out to contact@example.com or a team coordinator "
                            "after onboarding."
                        ),
                    },
                    {
                        "question": "Where are shared documents stored?",
                        "answer": (
                            "Guides, notes, and slide decks live in the shared folder "
                            "linked below."
                        ),
                    },
                ],
            ),
            _space("Space-wiki-9", "28px"),
            _heading("Heading-wiki-3", "Essential Links", level="3", size=16),
            _space("Space-wiki-10", "8px"),
            _linktree(
                "LinkTree-wiki-1",
                [
                    _btn("Shared Drive", icon="Book"),
                    _btn("Team Chat", variant="secondary", icon="Telegram"),
                    _btn("Repositories", variant="secondary", icon="GitHub"),
                ],
            ),
            _space("Space-wiki-bottom", "64px"),
        ],
        root_overrides={
            "fontFamily": "Inter",
            "contentWidth": "960px",
            "accentColor": "#0369a1",
            "borderRadius": "8px",
        },
    ),
}


def upgrade() -> None:
    stmt = sa.text(
        """
        UPDATE page_templates
        SET page_content = CAST(:page_content AS jsonb),
            updated_at = NOW()
        WHERE slug = :slug
        """
    )
    conn = op.get_bind()
    for slug, content in TEMPLATE_CONTENT_BY_SLUG.items():
        conn.execute(
            stmt,
            {
                "slug": slug,
                "page_content": json.dumps(content),
            },
        )


def downgrade() -> None:
    # Previous curated template copy is seeded by a7c9e2d4f1b8_seed_curated_page_templates.py;
    # keeping downgrade as a safe no-op avoids reintroducing personal/org-specific placeholder text.
    pass
