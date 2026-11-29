import { describe, it, expect } from "vitest";
import {
  detectSystemLanguage,
  formatI18n,
  getEffectiveLanguage,
  translations,
} from "./index";
import { zhTW } from "./locales/zh-TW";
import { en } from "./locales/en";

describe("i18n module", () => {
  it("resolves effective language correctly", () => {
    expect(getEffectiveLanguage("en")).toBe("en");
    expect(getEffectiveLanguage("zh-TW")).toBe("zh-TW");
    const autoLang = getEffectiveLanguage("auto");
    expect(["zh-TW", "en"]).toContain(autoLang);
  });

  it("formats interpolation strings accurately", () => {
    const formatted = formatI18n("Hello {name}, count is {count}", {
      name: "William",
      count: 42,
    });
    expect(formatted).toBe("Hello William, count is 42");
  });

  it("has parity between zh-TW and en dictionary keys", () => {
    const getKeys = (obj: Record<string, any>, prefix = ""): string[] => {
      let keys: string[] = [];
      for (const [k, v] of Object.entries(obj)) {
        const fullKey = prefix ? `${prefix}.${k}` : k;
        if (typeof v === "object" && v !== null) {
          keys = keys.concat(getKeys(v, fullKey));
        } else {
          keys.push(fullKey);
        }
      }
      return keys.sort();
    };

    const zhKeys = getKeys(zhTW);
    const enKeys = getKeys(en);

    expect(zhKeys).toEqual(enKeys);
    expect(zhKeys.length).toBeGreaterThan(20);
  });

  it("provides valid translation objects in translations map", () => {
    expect(translations["zh-TW"].common.confirm).toBe("確認");
    expect(translations.en.common.confirm).toBe("Confirm");
    expect(translations["zh-TW"].settings.language.zhTW).toBe("繁體中文 (Traditional Chinese)");
    expect(translations.en.settings.language.en).toBe("English");
  });
});
