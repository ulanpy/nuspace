"""The events board lists soonest first, keeps events in progress, and has a Past view."""

from datetime import datetime, timedelta, timezone

import pytest
from backend.modules.events.models import Event, EventStatus, EventType, RegistrationPolicy
from backend.tests.harness import Viewer
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

HOUR = timedelta(hours=1)


async def add_event(
    db: async_sessionmaker[AsyncSession],
    owner: Viewer,
    name: str,
    *,
    starts: timedelta,
    ends: timedelta,
    type: EventType = EventType.social,
) -> int:
    now = datetime.now(timezone.utc)
    async with db.begin() as session:
        event = Event(
            creator_sub=owner.sub,
            policy=RegistrationPolicy.open,
            name=name,
            place="Block 3",
            start_datetime=now + starts,
            end_datetime=now + ends,
            description="x",
            type=type,
            status=EventStatus.approved,
        )
        session.add(event)
        await session.flush()
        return event.id


async def names(viewer: Viewer, **params: str) -> list[str]:
    response = await viewer.client.get(
        "/api/events", params={"event_status": "approved", "size": 50, **params}
    )
    assert response.status_code == 200, response.text
    return [item["name"] for item in response.json()["items"]]


@pytest.mark.asyncio
async def test_upcoming_keeps_an_event_already_in_progress(
    db: async_sessionmaker[AsyncSession], owner: Viewer, member: Viewer
) -> None:
    await add_event(db, owner, "Over", starts=-48 * HOUR, ends=-47 * HOUR)
    await add_event(db, owner, "Festival", starts=-24 * HOUR, ends=24 * HOUR)
    await add_event(db, owner, "Later", starts=48 * HOUR, ends=49 * HOUR)

    now = datetime.now(timezone.utc).isoformat()

    assert await names(member, from_datetime=now) == ["Festival", "Later"]


@pytest.mark.asyncio
async def test_past_lists_ended_events_newest_first(
    db: async_sessionmaker[AsyncSession], owner: Viewer, member: Viewer
) -> None:
    await add_event(db, owner, "Oldest", starts=-72 * HOUR, ends=-71 * HOUR)
    await add_event(db, owner, "Recent", starts=-5 * HOUR, ends=-4 * HOUR)
    await add_event(db, owner, "Running", starts=-1 * HOUR, ends=HOUR)
    await add_event(db, owner, "Later", starts=48 * HOUR, ends=49 * HOUR)
    await add_event(
        db, owner, "Old recruitment", starts=-80 * HOUR, ends=-30 * HOUR, type=EventType.recruitment
    )

    assert await names(member, past="true") == ["Recent", "Old recruitment", "Oldest"]
