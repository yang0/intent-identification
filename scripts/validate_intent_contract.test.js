import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  ALLOWED_PRECISION_MODES,
  ALLOWED_STATUSES,
  DEFAULT_CONTRACT_VERSION,
  loadIntentContract,
  normalizeConstraints,
  parseCliArgs,
  validateIntentContract,
} from "./validate_intent_contract.js";

function createTempJsonFile(payload) {
  const directoryPath = mkdtempSync(join(tmpdir(), "intent-contract-"));
  const filePath = join(directoryPath, "payload.json");
  writeFileSync(filePath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");

  return {
    cleanup() {
      rmSync(directoryPath, { force: true, recursive: true });
    },
    filePath,
  };
}

describe("validate_intent_contract", () => {
  test("requires an input file", () => {
    expect(() => parseCliArgs([])).toThrow("--input-file is required.");
  });

  test("rejects unexpected positional arguments", () => {
    expect(() => parseCliArgs(["payload.json"])).toThrow("Unexpected positional argument: payload.json");
  });

  test("validates a READY contract", () => {
    const payload = validateIntentContract({
      contractVersion: DEFAULT_CONTRACT_VERSION,
      status: "READY",
      intent: {
        objective: "Find long-form YouTube URLs for audience research",
        targetSubject: "pilates",
        targetAudience: "young women interested in lifestyle-led pilates identity",
        deliverable: "a filtered list of long-form YouTube video URLs",
        successCriteria: "videos are useful for transcript mining",
        explorationAngles: ["day in the life", "vlog", "vlog"],
        constraints: {
          language: "en",
          minDurationSeconds: 1200,
          precisionMode: "precision-first",
          resultLimit: 12,
        },
        mustInclude: ["pilates"],
        mustExclude: ["shorts"],
      },
      openQuestions: [],
    });

    expect(payload.status).toBe("READY");
    expect(payload.intent.explorationAngles).toEqual(["day in the life", "vlog"]);
    expect(payload.intent.constraints.resultLimit).toBe(12);
  });

  test("requires open questions when clarification is still needed", () => {
    expect(() =>
      validateIntentContract({
        contractVersion: DEFAULT_CONTRACT_VERSION,
        status: "NEEDS_CLARIFICATION",
        intent: {
          objective: "Find relevant content",
          targetSubject: "pilates",
          targetAudience: "",
          deliverable: "URLs",
          successCriteria: "",
          explorationAngles: [],
          constraints: {},
          mustInclude: [],
          mustExclude: [],
        },
        openQuestions: [],
      })
    ).toThrow("intentContract.openQuestions must contain at least one question when status is NEEDS_CLARIFICATION.");
  });

  test("rejects READY contracts with missing required intent fields", () => {
    expect(() =>
      validateIntentContract({
        contractVersion: DEFAULT_CONTRACT_VERSION,
        status: "READY",
        intent: {
          objective: "Find content",
          targetSubject: "pilates",
          targetAudience: "",
          deliverable: "URLs",
          successCriteria: "usable results",
          explorationAngles: [],
          constraints: {},
          mustInclude: [],
          mustExclude: [],
        },
        openQuestions: [],
      })
    ).toThrow("intent.targetAudience must be a non-empty string.");
  });

  test("validates generic constraints and known precision modes", () => {
    expect(normalizeConstraints({
      includeAdult: false,
      language: "en",
      precisionMode: "recall-first",
      tags: ["pilates", "routine"],
    })).toEqual({
      includeAdult: false,
      language: "en",
      precisionMode: "recall-first",
      tags: ["pilates", "routine"],
    });

    expect(() => normalizeConstraints({ precisionMode: "balanced" })).toThrow(
      "intent.constraints.precisionMode must be 'precision-first' or 'recall-first'.",
    );
  });

  test("loads contract files from disk", () => {
    const tempFile = createTempJsonFile({
      contractVersion: DEFAULT_CONTRACT_VERSION,
      status: "READY",
      intent: {
        objective: "Find long-form YouTube URLs for audience research",
        targetSubject: "pilates",
        targetAudience: "young women interested in lifestyle-led pilates identity",
        deliverable: "a filtered list of long-form YouTube video URLs",
        successCriteria: "videos are useful for transcript mining",
        explorationAngles: ["day in the life", "vlog"],
        constraints: {
          language: "en",
          minDurationSeconds: 1200,
          precisionMode: "precision-first",
        },
        mustInclude: ["pilates"],
        mustExclude: ["shorts"],
      },
      openQuestions: [],
    });

    try {
      const payload = loadIntentContract(tempFile.filePath);
      expect(payload.intent.targetSubject).toBe("pilates");
      expect(payload.intent.constraints.minDurationSeconds).toBe(1200);
    } finally {
      tempFile.cleanup();
    }
  });

  test("exports stable contract constants", () => {
    expect(DEFAULT_CONTRACT_VERSION).toBe("intent_contract_v1");
    expect(ALLOWED_STATUSES).toEqual(new Set(["READY", "NEEDS_CLARIFICATION"]));
    expect(ALLOWED_PRECISION_MODES.has("precision-first")).toBe(true);
    expect(ALLOWED_PRECISION_MODES.has("recall-first")).toBe(true);
  });
});
