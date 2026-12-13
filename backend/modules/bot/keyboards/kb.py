"""Inline and reply keyboards for Telegram handlers."""

from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup
from backend.modules.bot.keyboards.callback_factory import ConfirmTelegramUser


def kb_url(url: str) -> InlineKeyboardMarkup:
    """Single button linking to the public nuspace site."""
    return InlineKeyboardMarkup(
        row_width=1, inline_keyboard=[[InlineKeyboardButton(text="nuspace", url=url)]]
    )


def kb_confirmation(token: str) -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(inline_keyboard=[[
        InlineKeyboardButton(
            text="Yes", style="success",
            callback_data=ConfirmTelegramUser(token=token, confirm=True).pack(),
        ),
        InlineKeyboardButton(
            text="No", style="danger",
            callback_data=ConfirmTelegramUser(token=token, confirm=False).pack(),
        ),
    ]])
