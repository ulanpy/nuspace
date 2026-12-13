from aiogram.types import RichBlockButtons, Update


def test_update_accepts_rich_message_buttons() -> None:
    update = Update.model_validate({
        "update_id": 1,
        "message": {
            "message_id": 1,
            "date": 0,
            "chat": {"id": 1, "type": "private"},
            "rich_message": {"blocks": [{"type": "buttons", "buttons": []}]},
        },
    })
    assert update.message is not None
    assert update.message.rich_message is not None
    assert isinstance(update.message.rich_message.blocks[0], RichBlockButtons)
