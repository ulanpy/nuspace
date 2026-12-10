"""Seed curated Page templates (`about-page`, `cv-resume`, `portfolio`, `link-hub`, `blog`).

Also seeds `marketplace` and `wiki`.

Revision ID: a7c9e2d4f1b8
Revises: 6a92b7c13d01
Create Date: 2026-12-10 02:50:00.000000
"""

import json
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "a7c9e2d4f1b8"
down_revision: str | None = "6a92b7c13d01"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_DEFAULT_ROOT_PROPS = {
    "backgroundColor": "#ffffff",
    "textColor": "",
    "accentColor": "#1d4ed8",
    "fontFamily": "Onest Variable",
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


TEMPLATES: list[dict] = [
    {
        "slug": "about-page",
        "name": "About Page",
        "description": "Introduce a club, event, organization, or campus initiative.",
        "sort_order": 1,
        "page_content": _doc(
            [
                _space("Space-about-top", "32px"),
                _hero(
                    "Hero-about-1",
                    "NU Robotics Club",
                    "<p>Designing autonomous systems, hosting hardware workshops, "
                    "and competing internationally since 2019.</p>",
                    buttons=[
                        _btn("Join the club", icon="Users"),
                        _btn("Upcoming events", variant="secondary", icon="Calendar"),
                    ],
                ),
                _space("Space-about-1", "32px"),
                _stats(
                    "Stats-about-1",
                    [
                        {"title": "Active members", "description": "140+"},
                        {"title": "Workshops hosted", "description": "18"},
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
                            "Weekly Lab Sessions",
                            "Hands-on prototyping every Thursday at 18:00 in Block 7.",
                            badge="Weekly",
                            buttons=[
                                _btn(
                                    "Lab schedule",
                                    variant="secondary",
                                    size="small",
                                    icon="Clock",
                                ),
                            ],
                        ),
                        _card(
                            "Card-about-2",
                            "Annual Robocon",
                            "Campus-wide robotics hackathon open to every school and major.",
                            badge="Flagship",
                            buttons=[
                                _btn(
                                    "Event rules",
                                    variant="secondary",
                                    size="small",
                                    icon="Award",
                                ),
                            ],
                        ),
                        _card(
                            "Card-about-3",
                            "Open Hardware Library",
                            "Borrow microcontrollers, sensors, and tools for term builds.",
                            badge="Resources",
                            buttons=[
                                _btn("Inventory", variant="secondary", size="small", icon="Cpu"),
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
                                "No prior hardware background needed. New members start "
                                "with our introductory electronics and CAD sessions."
                            ),
                        },
                        {
                            "question": "When do applications open?",
                            "answer": (
                                "Recruitment opens at the start of Fall and Spring "
                                "semesters, or reach out anytime on Telegram."
                            ),
                        },
                    ],
                ),
                _space("Space-about-7", "24px"),
                _callout(
                    "Callout-about-1",
                    "Questions or collaborations?",
                    "Write to club@nu.edu.kz or stop by Room 7.214 during lab hours.",
                    tone="emphasis",
                    icon="Mail",
                ),
                _space("Space-about-bottom", "64px"),
            ],
            root_overrides={
                "fontFamily": "Onest Variable",
                "contentWidth": "960px",
                "accentColor": "#1d4ed8",
            },
        ),
    },
    {
        "slug": "cv-resume",
        "name": "CV / Resume",
        "description": "Clean personal resume with experience, education, and contact links.",
        "sort_order": 2,
        "page_content": _doc(
            [
                _space("Space-cv-top", "48px"),
                _heading("Heading-cv-1", "Aiger Bergenov", level="1", size=20),
                _space("Space-cv-1", "8px"),
                _text(
                    "Text-cv-1",
                    "Computer Science Senior · Systems & ML Engineering · Astana, KZ",
                ),
                _space("Space-cv-2", "20px"),
                _callout(
                    "Callout-cv-1",
                    "Availability",
                    "Graduating May 2027 · Open to Software Engineering and Research roles.",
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
                    "<h3>Software Engineering Intern — Campus Cloud Lab</h3>"
                    "<p><em>May 2026 – Aug 2026</em></p>"
                    "<ul><li>Built async FastAPI services handling 4k req/min over "
                    "PostgreSQL.</li>"
                    "<li>Cut p95 query latency by 42% through composite indexes and "
                    "caching.</li></ul>"
                    "<h3>Undergraduate Teaching Assistant — Algorithms</h3>"
                    "<p><em>Sep 2025 – Present</em></p>"
                    "<ul><li>Lead weekly recitations and code reviews for 60 students.</li></ul>",
                ),
                _space("Space-cv-6", "28px"),
                _divider("Divider-cv-2"),
                _space("Space-cv-7", "24px"),
                _heading("Heading-cv-3", "Education & Stack"),
                _space("Space-cv-8", "12px"),
                _richtext(
                    "RichText-cv-2",
                    "<h3>Nazarbayev University</h3>"
                    "<p>B.S. in Computer Science · GPA 3.85 / 4.00</p>"
                    "<p><strong>Languages:</strong> Python, TypeScript, Go, SQL<br/>"
                    "<strong>Tools:</strong> FastAPI, React, PostgreSQL, Docker, Linux</p>",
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
                        _btn("Email", variant="secondary", icon="Mail"),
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
    },
    {
        "slug": "portfolio",
        "name": "Portfolio",
        "description": "Showcase projects, research demos, and creative work in a visual grid.",
        "sort_order": 3,
        "page_content": _doc(
            [
                _space("Space-port-top", "36px"),
                _hero(
                    "Hero-port-1",
                    "Selected Work",
                    "<p>Software builder focused on developer tooling, distributed systems, "
                    "and fast interfaces.</p>",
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
                            "Campus Transit Live",
                            "Real-time bus arrival map and delay estimator for daily commuters.",
                            subtitle="TypeScript · FastAPI · PostGIS",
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
                            "Syllabus Search Engine",
                            "Hybrid lexical + semantic index across 2,200+ course syllabi.",
                            subtitle="Python · Meilisearch · pgvector",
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
                            "Degree Audit Planner",
                            "Interactive graduation checklist and GPA simulator for NU students.",
                            subtitle="React · TanStack Router",
                            buttons=[
                                _btn("Open App", size="small", icon="Rocket"),
                            ],
                        ),
                        _card(
                            "Card-port-4",
                            "TinyRaft KV",
                            "Educational Raft key-value store with partition fault visualizer.",
                            subtitle="Go · WebSockets",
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
                "fontFamily": "Onest Variable",
                "contentWidth": "960px",
                "accentColor": "#0f766e",
            },
        ),
    },
    {
        "slug": "link-hub",
        "name": "Link Hub",
        "description": "Compact mobile-first directory for socials, channels, and key links.",
        "sort_order": 4,
        "page_content": _doc(
            [
                _space("Space-lh-top", "56px"),
                _heading("Heading-lh-1", "@yourhandle", level="1", size=20, align="center"),
                _space("Space-lh-1", "8px"),
                _text(
                    "Text-lh-1",
                    "Clubs, projects, channels, and resources — all in one place.",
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
                "fontFamily": "Onest Variable",
                "contentWidth": "640px",
                "accentColor": "#1d4ed8",
                "borderRadius": "16px",
            },
        ),
    },
    {
        "slug": "blog",
        "name": "Blog Post",
        "description": "Editorial reading layout for essays, engineering notes, and updates.",
        "sort_order": 5,
        "page_content": _doc(
            [
                _space("Space-blog-top", "48px"),
                _heading(
                    "Heading-blog-1",
                    "How We Scaled Course Search Across Campus",
                    level="1",
                    size=20,
                ),
                _space("Space-blog-1", "8px"),
                _text(
                    "Text-blog-1",
                    "Published Dec 10, 2026 · 5 min read · Engineering Notes",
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
                    "<ul><li>First key observation or latency improvement.</li>"
                    "<li>Second architectural choice that kept operations simple.</li>"
                    "<li>Third lesson you would repeat next semester.</li></ul>"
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
                            "Writing Better Study Guides",
                            "Notes on clarity, worked examples, and structuring exam prep.",
                            subtitle="Nov 2026",
                            buttons=[
                                _btn("Read post", variant="secondary", size="small"),
                            ],
                        ),
                        _card(
                            "Card-blog-2",
                            "Semester Wrap-Up",
                            "Highlights, lessons learned, and metrics from the fall release.",
                            subtitle="Oct 2026",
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
    },
    {
        "slug": "marketplace",
        "name": "Marketplace",
        "description": "Showcase merch, items, tickets, or services with cards, pricing, and FAQ.",
        "sort_order": 6,
        "page_content": _doc(
            [
                _space("Space-mkt-top", "32px"),
                _hero(
                    "Hero-mkt-1",
                    "Campus Drop — Fall Edition",
                    "<p>Limited-run hoodies, totes, and stickers available for on-campus "
                    "pickup.</p>",
                    buttons=[
                        _btn("Order via Telegram", icon="ShoppingBag"),
                        _btn("Size guide", variant="secondary", icon="Store"),
                    ],
                ),
                _space("Space-mkt-1", "16px"),
                _callout(
                    "Callout-mkt-1",
                    "Pickup Schedule",
                    "Orders placed before Friday 18:00 can be picked up Saturday 14:00–17:00.",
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
                            "Heavyweight Club Hoodie",
                            "420gsm cotton fleece, embroidered crest, sizes S–XL.",
                            subtitle="14 500 KZT",
                            badge="In Stock",
                            buttons=[
                                _btn(
                                    "Reserve size",
                                    size="small",
                                    icon="ShoppingBag",
                                ),
                            ],
                        ),
                        _card(
                            "Card-mkt-2",
                            "Canvas Tote Bag",
                            "Fits a 16-inch laptop plus textbooks. Reinforced straps.",
                            subtitle="4 000 KZT",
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
                            "Sticker Pack (6 pcs)",
                            "Waterproof matte vinyl die-cut stickers for laptops.",
                            subtitle="1 500 KZT",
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
                            "answer": "Kaspi transfer or cash at pickup once confirmed.",
                        },
                        {
                            "question": "Can I exchange sizes?",
                            "answer": "Unworn items can be swapped at the table while stock lasts.",
                        },
                        {
                            "question": "Do you deliver outside campus?",
                            "answer": "Pickup is on-campus only at the Main Atrium booth.",
                        },
                    ],
                ),
                _space("Space-mkt-bottom", "64px"),
            ],
            root_overrides={
                "fontFamily": "Onest Variable",
                "contentWidth": "1280px",
                "accentColor": "#1d4ed8",
            },
        ),
    },
    {
        "slug": "wiki",
        "name": "Wiki / Resource Guide",
        "description": "Structured handbook, onboarding docs, or study guide with expandable FAQ.",
        "sort_order": 7,
        "page_content": _doc(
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
                    "Maintained by Coordinators · Updated December 2026",
                ),
                _space("Space-wiki-2", "20px"),
                _callout(
                    "Callout-wiki-1",
                    "Start here in your first week",
                    "Covers lab access, chat channels, and core club workflows in one place.",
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
                            "Activate your student badge and join the Telegram workspace.",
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
                                    "GitHub Org",
                                    variant="secondary",
                                    size="small",
                                    icon="GitHub",
                                ),
                            ],
                        ),
                        _card(
                            "Card-wiki-3",
                            "Policies & Safety",
                            "Room booking etiquette, gear checkout, and reimbursements.",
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
                    "<p>Document step-by-step instructions here so members don't need "
                    "to ask in chat every semester.</p>"
                    "<h3>Equipment Checkout</h3>"
                    "<p>Log borrowed items in the inventory sheet and return within 48h.</p>"
                    "<h3>Event Proposals</h3>"
                    "<p>Submit room requests at least 10 business days before the date.</p>",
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
                            "question": "Who approves lab keycard requests?",
                            "answer": "Send your ID number to the lab lead after orientation.",
                        },
                        {
                            "question": "Where are meeting slides archived?",
                            "answer": "Weekly slide decks live in the shared Drive folder below.",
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
                        _btn("Team Telegram", variant="secondary", icon="Telegram"),
                        _btn("GitHub Org", variant="secondary", icon="GitHub"),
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
    },
]


def upgrade() -> None:
    stmt = sa.text(
        """
        INSERT INTO page_templates (
            slug, name, description, page_content, thumbnail, sort_order, is_active
        )
        VALUES (
            :slug, :name, :description, CAST(:page_content AS jsonb), NULL, :sort_order, TRUE
        )
        ON CONFLICT (slug) DO UPDATE SET
            name = EXCLUDED.name,
            description = EXCLUDED.description,
            page_content = EXCLUDED.page_content,
            sort_order = EXCLUDED.sort_order,
            is_active = TRUE,
            updated_at = NOW()
        """
    )
    conn = op.get_bind()
    for tpl in TEMPLATES:
        conn.execute(
            stmt,
            {
                "slug": tpl["slug"],
                "name": tpl["name"],
                "description": tpl["description"],
                "page_content": json.dumps(tpl["page_content"]),
                "sort_order": tpl["sort_order"],
            },
        )


def downgrade() -> None:
    slugs = [tpl["slug"] for tpl in TEMPLATES]
    op.execute(
        sa.text("DELETE FROM page_templates WHERE slug = ANY(:slugs)").bindparams(slugs=slugs)
    )
