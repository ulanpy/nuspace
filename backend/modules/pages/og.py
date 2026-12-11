from fastapi import Request

from backend.common.og import Card, canonical_url, one_line, readable
from backend.common.schemas import Infra
from backend.modules.pages.service import PageService


def _select_og_image(page_response) -> str | None:
    banner_url = None
    profile_url = None
    fallback_url = None
    for media in page_response.media:
        url = getattr(media, "url", "")
        if not url:
            continue
        if fallback_url is None:
            fallback_url = url
        media_format = getattr(media, "media_format", "")
        media_format_value = getattr(media_format, "value", media_format)
        if media_format_value == "banner":
            banner_url = url
        elif media_format_value == "profile":
            profile_url = url
    return banner_url or profile_url or fallback_url


async def page_card(
    request: Request, slug: str, user, infra: Infra, page_service: PageService
) -> Card | None:
    """The card for `my.nuspace.kz/p/<slug>`, or None when the viewer may not read it."""
    page_response = await readable(
        page_service.get_page_response(infra=infra, slug=slug, user=user)
    )
    if page_response is None:
        return None
    title = page_response.name or "Page"
    description = (
        one_line(page_response.description, 220)
        if page_response.description
        else f"Learn about {title} on Nuspace."
    )
    return Card(
        title=title,
        description=description,
        url=canonical_url(request, f"/p/{page_response.slug}"),
        image=_select_og_image(page_response),
        link_text="View page",
    )


async def template_card(
    request: Request, slug: str, page_service: PageService
) -> Card | None:
    """The card for `my.nuspace.kz/t/<slug>`, or None when inactive or missing."""
    template = await readable(page_service.get_page_template(slug))
    if template is None:
        return None
    description = (
        one_line(template.description, 220)
        if template.description
        else f"Preview {template.name} template on Nuspace."
    )
    return Card(
        title=template.name,
        description=description,
        url=canonical_url(request, f"/t/{template.slug}"),
        image=template.thumbnail,
        link_text="Preview template",
    )
