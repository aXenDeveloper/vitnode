import { describe, expect, it } from "vitest";

import {
  getCollectionCoverage,
  getCollectionCoverageBar,
  getCollectionStatus,
} from "./collection-status";

/** A registered collection: an indexer exists, so `total` is a real count. */
const registered = (indexed: number, total: number) => ({
  hasIndexer: true,
  indexed,
  total,
});

const unmanaged = (indexed: number) => ({
  hasIndexer: false,
  indexed,
  total: null,
});

describe("getCollectionStatus", () => {
  it("reports empty when nothing is indexed", () => {
    expect(getCollectionStatus(registered(0, 0))).toBe("empty");
    expect(getCollectionStatus(registered(0, 10))).toBe("empty");
  });

  it("reports stale when fewer items are indexed than the source has", () => {
    expect(getCollectionStatus(registered(5, 10))).toBe("stale");
  });

  it("reports indexed only when the counts match exactly", () => {
    expect(getCollectionStatus(registered(10, 10))).toBe("indexed");
  });

  it("reports stale when more items are indexed than the source has", () => {
    // Documents surviving for records that no longer qualify. Calling this
    // healthy is how a stale index stays invisible.
    expect(getCollectionStatus(registered(11, 10))).toBe("stale");
    expect(getCollectionStatus(registered(10, 0))).toBe("stale");
  });

  it("never calls an over-indexed collection healthy", () => {
    for (const indexed of [1, 2, 11, 100]) {
      expect(getCollectionStatus(registered(indexed, 0))).not.toBe("indexed");
    }
    expect(getCollectionStatus(registered(11, 10))).not.toBe("indexed");
  });

  it.each([
    ["an engine missing documents", 1, "stale"],
    ["an engine in sync", 167, "indexed"],
    ["an engine that could not be counted", null, "indexed"],
  ] as const)("judges %s by its own count", (_, engineDocuments, status) => {
    // The canonical table is complete; searches read the engine, so only its
    // count says whether readers find the collection.
    expect(
      getCollectionStatus({
        ...registered(167, 167),
        documents: 167,
        engineDocuments,
      }),
    ).toBe(status);
  });

  describe("collections with no rebuild indexer", () => {
    it("reports unmanaged when documents have no indexer", () => {
      expect(getCollectionStatus(unmanaged(11))).toBe("unmanaged");
    });

    it("decides on indexer availability before comparing counts", () => {
      // The trap this exists for: the old `total = indexed` fallback made
      // `indexed === total` true, so an unrebuildable collection read as healthy.
      expect(
        getCollectionStatus({ hasIndexer: false, indexed: 11, total: 11 }),
      ).toBe("unmanaged");
      expect(
        getCollectionStatus({ hasIndexer: false, indexed: 1, total: 1 }),
      ).toBe("unmanaged");
    });

    it("reports empty rather than unmanaged when there is nothing indexed", () => {
      // Nothing indexed, so nothing to say about how it would be rebuilt.
      expect(getCollectionStatus(unmanaged(0))).toBe("empty");
    });
  });
});

describe("getCollectionCoverage", () => {
  it("returns a whole-percent ratio of indexed to total", () => {
    expect(getCollectionCoverage(registered(5, 10))).toBe(50);
    expect(getCollectionCoverage(registered(10, 10))).toBe(100);
  });

  it("returns 0 when there is nothing to cover", () => {
    expect(getCollectionCoverage(registered(0, 0))).toBe(0);
    expect(getCollectionCoverage(registered(0, 10))).toBe(0);
  });

  it("rounds to the nearest percent", () => {
    expect(getCollectionCoverage(registered(1, 3))).toBe(33);
  });

  it("reports past 100 rather than hiding an over-indexed collection", () => {
    expect(getCollectionCoverage(registered(11, 10))).toBe(110);
    expect(getCollectionCoverage(registered(10, 0))).toBe(100);
  });

  it("returns null when there is no source count", () => {
    // Not 100: there is nothing to be complete against.
    expect(getCollectionCoverage(unmanaged(11))).toBeNull();
    expect(getCollectionCoverage(unmanaged(0))).toBeNull();
  });
});

describe("getCollectionCoverageBar", () => {
  it("clamps the drawn width to the track", () => {
    expect(getCollectionCoverageBar(registered(11, 10))).toBe(100);
    expect(getCollectionCoverageBar(registered(200, 10))).toBe(100);
  });

  it("matches the measured coverage below the cap", () => {
    expect(getCollectionCoverageBar(registered(5, 10))).toBe(50);
    expect(getCollectionCoverageBar(registered(0, 10))).toBe(0);
  });

  it("draws nothing without a source count", () => {
    expect(getCollectionCoverageBar(unmanaged(11))).toBeNull();
  });
});

describe("multi-language collections", () => {
  const localized = {
    documents: 6,
    hasIndexer: true,
    indexed: 3,
    languages: [
      { documents: 3, languageCode: "en", lastIndexedAt: null },
      { documents: 3, languageCode: "pl", lastIndexedAt: null },
    ],
    total: 6,
  };

  it("measures coverage in documents, not distinct items", () => {
    // Three records in two languages is six documents. Comparing three against
    // six would report a fully-indexed collection as half covered.
    expect(getCollectionCoverage(localized)).toBe(100);
    expect(getCollectionStatus(localized)).toBe("indexed");
  });

  it("still measures a single-language collection in items", () => {
    expect(
      getCollectionCoverage({
        documents: 3,
        indexed: 3,
        languages: [],
        total: 3,
      }),
    ).toBe(100);
  });

  it("reads a response that predates the per-language breakdown", () => {
    // A web app deployed against an older API gets no `languages` at all, and
    // that is the single-language case rather than a crash.
    expect(getCollectionCoverage({ indexed: 3, total: 3 })).toBe(100);
  });

  it("still reports a half-finished language as stale", () => {
    expect(
      getCollectionStatus({
        ...localized,
        documents: 4,
        languages: localized.languages,
      }),
    ).toBe("stale");
  });
});
