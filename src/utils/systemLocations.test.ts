import { describe, expect, it } from "vitest";
import type { SystemLocations } from "../types";
import {
  DRIVES_POLL_INTERVAL_MS,
  areSystemLocationsEqual,
} from "./systemLocations";

function makeLocations(overrides?: Partial<SystemLocations>): SystemLocations {
  return {
    osPlatform: "windows",
    homeDir: "C:/Users/tester",
    specialLocations: [
      { id: "home", label: "Home", path: "C:/Users/tester", icon: "home" },
    ],
    volumes: [
      {
        name: "C: (System)",
        mountPoint: "C:/",
        fileSystem: "NTFS",
        totalSpace: 500_000_000_000,
        availableSpace: 200_000_000_000,
        isRemovable: false,
      },
      {
        name: "D: (Data)",
        mountPoint: "D:/",
        fileSystem: "NTFS",
        totalSpace: 1_000_000_000_000,
        availableSpace: 400_000_000_000,
        isRemovable: false,
      },
    ],
    ...overrides,
  };
}

describe("systemLocations helpers", () => {
  it("defines a 5-second background polling interval", () => {
    expect(DRIVES_POLL_INTERVAL_MS).toBe(5000);
  });

  it("treats identical snapshots as equal to prevent unnecessary re-renders", () => {
    const a = makeLocations();
    const b = makeLocations();
    expect(areSystemLocationsEqual(a, b)).toBe(true);
    expect(areSystemLocationsEqual(null, null)).toBe(true);
  });

  it("detects null-to-loaded transitions", () => {
    const a = makeLocations();
    expect(areSystemLocationsEqual(null, a)).toBe(false);
    expect(areSystemLocationsEqual(a, null)).toBe(false);
  });

  it("detects free-space changes on any drive", () => {
    const prev = makeLocations();
    const next = makeLocations({
      volumes: [
        prev.volumes[0],
        {
          ...prev.volumes[1],
          availableSpace: prev.volumes[1].availableSpace - 1024 * 1024,
        },
      ],
    });
    expect(areSystemLocationsEqual(prev, next)).toBe(false);
  });

  it("detects newly mounted or ejected drives (e.g., USB or RAM disk)", () => {
    const prev = makeLocations();
    const mounted = makeLocations({
      volumes: [
        ...prev.volumes,
        {
          name: "R: (MEMFS)",
          mountPoint: "R:/",
          fileSystem: "NTFS",
          totalSpace: 8_000_000_000,
          availableSpace: 8_000_000_000,
          isRemovable: true,
        },
      ],
    });
    expect(areSystemLocationsEqual(prev, mounted)).toBe(false);
    expect(areSystemLocationsEqual(mounted, prev)).toBe(false);
  });

  it("detects drive label or filesystem changes", () => {
    const prev = makeLocations();
    const renamed = makeLocations({
      volumes: [
        { ...prev.volumes[0], name: "C: (Windows)" },
        prev.volumes[1],
      ],
    });
    expect(areSystemLocationsEqual(prev, renamed)).toBe(false);
  });
});
