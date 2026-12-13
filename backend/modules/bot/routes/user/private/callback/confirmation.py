from typing import Callable

from aiogram import Router
from aiogram.types import CallbackQuery
from backend.modules.bot.keyboards.callback_factory import ConfirmTelegramUser
from backend.modules.bot.services.link import TelegramLinkService

router = Router()


@router.callback_query(ConfirmTelegramUser.filter())
async def confirmation_buttons(
    c: CallbackQuery,
    callback_data: ConfirmTelegramUser,
    telegram_link_service: TelegramLinkService,
    _: Callable[[str], str],
) -> None:
    """Consume the link on either confirmation or cancellation."""
    linked = await telegram_link_service.confirm_link(
        callback_data.token,
        c.from_user.id,
        confirm=callback_data.confirm,
    )
    if linked:
        await c.message.answer(_("Телеграм аккаунт успешно привязан!"))
    elif callback_data.confirm:
        await c.message.answer(
            _("This link has expired or was already used. Start again on Nuspace.")
        )
    else:
        await c.message.answer(
            _("Telegram linking cancelled. Start again on Nuspace for a new link.")
        )
    await c.answer()
    await c.message.delete()
