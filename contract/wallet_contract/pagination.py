"""Cursor pagination shape shared by Q1, Q3 and N2 (CC-007)."""

from typing import Generic, TypeVar

from pydantic import BaseModel, Field

T = TypeVar("T")


class Page(BaseModel, Generic[T]):
    """Subclass with a concrete name (for example `HistoryPage(Page[HistoryRow])`) so generated types stay readable."""

    items: list[T]
    next_cursor: str | None = Field(description="Opaque cursor for the next page. Null on the last page.")
