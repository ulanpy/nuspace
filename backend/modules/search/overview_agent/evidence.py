"""Request-local citation numbering for the Overview's Sources."""

from backend.modules.search.schemas import SearchResult


class Evidence:
    def __init__(self, sources: list[SearchResult]) -> None:
        self.sources = list(sources)
        self._numbers = {self._key(source): n for n, source in enumerate(sources, 1)}

    @staticmethod
    def _key(source: SearchResult) -> tuple:
        return source.id, source.url, source.title, source._course_section

    def register(self, source: SearchResult) -> int:
        key = self._key(source)
        if key not in self._numbers:
            self.sources.append(source)
            self._numbers[key] = len(self.sources)
        return self._numbers[key]
