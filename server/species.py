"""Facts and photos from iNaturalist, which includes Wikipedia summaries."""

import asyncio
import html
import re

import httpx

INAT = "https://api.inaturalist.org/v1"
STATUSES = {
    "LC": "Least concern",
    "NT": "Near threatened",
    "VU": "Vulnerable",
    "EN": "Endangered",
    "CR": "Critically endangered",
    "EW": "Extinct in the wild",
    "EX": "Extinct",
}


def plain_text(markup: str | None) -> str | None:
    return html.unescape(re.sub(r"<[^>]+>", "", markup)).strip() or None if markup else None


class SpeciesDirectory:
    def __init__(self, client: httpx.AsyncClient) -> None:
        self._client = client
        self._taxa: dict[str, dict | None] = {}
        self._info: dict[str, dict] = {}

    async def taxon(self, name: str) -> dict | None:
        """The iNaturalist entry, also when iNaturalist files the species under a newer name."""
        if name not in self._taxa:
            response = await self._client.get(f"{INAT}/taxa", params={"q": name, "rank": "species", "per_page": 5})
            response.raise_for_status()
            results = response.json()["results"]
            exact = [t for t in results if t["name"] == name]
            renamed = [t for t in results if t.get("matched_term") == name]
            self._taxa[name] = next(iter(exact + renamed), None)
        return self._taxa[name]

    async def common_name(self, name: str) -> str | None:
        try:
            taxon = await asyncio.wait_for(self.taxon(name), timeout=4)
        except (httpx.HTTPError, asyncio.TimeoutError):
            return None  # The scientific name still identifies the animal.
        return taxon and taxon.get("preferred_common_name")

    async def info(self, name: str) -> dict | None:
        if name in self._info:
            return self._info[name]
        taxon = await self.taxon(name)
        if not taxon:
            return None
        response = await self._client.get(f"{INAT}/taxa/{taxon['id']}")
        response.raise_for_status()
        detail = response.json()["results"][0]
        ancestors = {a["rank"]: a for a in detail.get("ancestors") or []}
        photo = detail.get("default_photo") or {}

        def label(rank: str) -> str | None:
            a = ancestors.get(rank)
            return a and (a.get("preferred_common_name") or a["name"])

        statuses = [s for s in detail.get("conservation_statuses") or [] if not s.get("place")]
        code = next((s["status"].upper() for s in statuses if s["status"].upper() in STATUSES), None)
        info = {
            "scientificName": detail["name"],
            "commonName": detail.get("preferred_common_name"),
            "summary": plain_text(detail.get("wikipedia_summary")),
            # Only openly licensed photos: iNaturalist also holds all-rights-reserved ones.
            "photoUrl": photo.get("medium_url") if photo.get("license_code") else None,
            "photoCredit": photo.get("attribution") if photo.get("license_code") else None,
            "family": label("family"),
            "order": label("order"),
            "conservationStatus": STATUSES.get(code),
            "sightings": detail.get("observations_count"),
            "wikipediaUrl": (detail.get("wikipedia_url") or "").replace("http://", "https://").replace(" ", "_") or None,
        }
        self._info[name] = info
        return info
