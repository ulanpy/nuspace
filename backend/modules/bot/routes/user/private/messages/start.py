from typing import Callable
from urllib.parse import urlsplit

from aiogram import Router
from aiogram.filters import CommandStart
from aiogram.types import Message
from backend.modules.bot.keyboards.kb import kb_url

router = Router()


@router.message(CommandStart(deep_link=False))
async def user_start(m: Message, public_url: str, _: Callable[[str], str]) -> None:
    """Plain /start: welcome message with link to the web app."""
    url = urlsplit(public_url)
    if url.hostname in {"localhost", "127.0.0.1", "::1"} or (
        url.hostname and url.hostname.endswith(".localhost")
    ):
        await m.answer(_("Welcome to Nuspace! Open the website in your browser to get started."))
        return
    await m.answer(
        _("Добро пожаловать в nuspace, перейди по ссылке ниже!"),
        reply_markup=kb_url(url=public_url),
    )
