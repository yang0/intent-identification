#!/usr/bin/env bun

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const DEFAULT_CONTRACT_VERSION = "intent_contract_v1";
const ALLOWED_STATUSES = new Set(["READY", "NEEDS_CLARIFICATION"]);
const ALLOWED_PRECISION_MODES = new Set(["precision-first", "recall-first"]);

function ensureFileExists(filePath, description) {
  if (!existsSync(filePath)) {
    throw new Error(`${description} not found: ${filePath}`);
  }
}

function parseCliArgs(argv) {
  const args = {
    inputFile: "",
  };

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];

    if (token === "--input-file") {
      index += 1;
      args.inputFile = requireOptionValue(argv, index, token);
      continue;
    }

    if (token.startsWith("--")) {
      throw new Error(`Unknown option: ${token}`);
    }

    throw new Error(`Unexpected positional argument: ${token}`);
  }

  if (!args.inputFile) {
    throw new Error("--input-file is required.");
  }

  return args;
}

function requireOptionValue(argv, index, optionName) {
  const value = argv[index];
  if (!value || value.startsWith("--")) {
    throw new Error(`${optionName} requires a value.`);
  }

  return value;
}

function loadJsonFile(filePath, description) {
  ensureFileExists(filePath, description);
  const payload = readFileSync(filePath, "utf8").trim();

  if (!payload) {
    throw new Error(`${description} is empty: ${filePath}`);
  }

  try {
    return JSON.parse(payload);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`${description} is not valid JSON: ${message}`);
  }
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function readRequiredString(objectValue, fieldName, prefix) {
  const rawValue = objectValue[fieldName];
  if (typeof rawValue !== "string") {
    throw new Error(`${prefix}.${fieldName} must be a non-empty string.`);
  }

  const trimmed = rawValue.trim();
  if (!trimmed) {
    throw new Error(`${prefix}.${fieldName} must be a non-empty string.`);
  }

  return trimmed;
}

function readOptionalString(objectValue, fieldName, prefix) {
  const rawValue = objectValue[fieldName];
  if (rawValue === undefined || rawValue === null) {
    return undefined;
  }

  if (typeof rawValue !== "string") {
    throw new Error(`${prefix}.${fieldName} must be a string when provided.`);
  }

  const trimmed = rawValue.trim();
  return trimmed || undefined;
}

function readStringArray(objectValue, fieldName, prefix, required = false) {
  const rawValue = objectValue[fieldName];

  if (rawValue === undefined || rawValue === null) {
    if (required) {
      throw new Error(`${prefix}.${fieldName} must be a non-empty array of strings.`);
    }

    return [];
  }

  if (!Array.isArray(rawValue)) {
    throw new Error(`${prefix}.${fieldName} must be an array of strings.`);
  }

  const normalized = rawValue.map((value) => {
    if (typeof value !== "string") {
      throw new Error(`${prefix}.${fieldName} must contain strings only.`);
    }

    const trimmed = value.trim();
    if (!trimmed) {
      throw new Error(`${prefix}.${fieldName} must not contain empty strings.`);
    }

    return trimmed;
  });

  if (required && normalized.length === 0) {
    throw new Error(`${prefix}.${fieldName} must be a non-empty array of strings.`);
  }

  return [...new Set(normalized)];
}

function normalizeConstraintValue(key, value) {
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) {
      throw new Error(`intent.constraints.${key} must not be an empty string.`);
    }

    if (key === "precisionMode" && !ALLOWED_PRECISION_MODES.has(trimmed)) {
      throw new Error("intent.constraints.precisionMode must be 'precision-first' or 'recall-first'.");
    }

    return trimmed;
  }

  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new Error(`intent.constraints.${key} must be a finite number.`);
    }

    if ((key === "minDurationSeconds" || key === "resultLimit") && (!Number.isInteger(value) || value <= 0)) {
      throw new Error(`intent.constraints.${key} must be a positive integer.`);
    }

    return value;
  }

  if (typeof value === "boolean") {
    return value;
  }

  if (Array.isArray(value)) {
    return readStringArray({ [key]: value }, key, "intent.constraints", false);
  }

  throw new Error(`intent.constraints.${key} must be a string, number, boolean, or array of strings.`);
}

function normalizeConstraints(rawValue) {
  if (rawValue === undefined || rawValue === null) {
    return {};
  }

  if (!isPlainObject(rawValue)) {
    throw new Error("intent.constraints must be a JSON object when provided.");
  }

  const normalized = {};
  for (const [key, value] of Object.entries(rawValue)) {
    normalized[key] = normalizeConstraintValue(key, value);
  }

  return normalized;
}

function validateIntent(rawIntent, requireComplete = true) {
  if (!isPlainObject(rawIntent)) {
    throw new Error("intent must be a JSON object.");
  }

  const readString = (fieldName) => {
    if (!requireComplete) {
      return readOptionalString(rawIntent, fieldName, "intent") ?? "";
    }

    return readRequiredString(rawIntent, fieldName, "intent");
  };

  return {
    constraints: normalizeConstraints(rawIntent.constraints),
    deliverable: readString("deliverable"),
    explorationAngles: readStringArray(rawIntent, "explorationAngles", "intent", false),
    mustExclude: readStringArray(rawIntent, "mustExclude", "intent", false),
    mustInclude: readStringArray(rawIntent, "mustInclude", "intent", false),
    objective: readString("objective"),
    successCriteria: readString("successCriteria"),
    targetAudience: readString("targetAudience"),
    targetSubject: readString("targetSubject"),
  };
}

function validateIntentContract(rawPayload) {
  if (!isPlainObject(rawPayload)) {
    throw new Error("Intent contract must be a JSON object.");
  }

  const contractVersion = readRequiredString(rawPayload, "contractVersion", "intentContract");
  if (contractVersion !== DEFAULT_CONTRACT_VERSION) {
    throw new Error(`intentContract.contractVersion must be '${DEFAULT_CONTRACT_VERSION}'.`);
  }

  const status = readRequiredString(rawPayload, "status", "intentContract");
  if (!ALLOWED_STATUSES.has(status)) {
    throw new Error("intentContract.status must be 'READY' or 'NEEDS_CLARIFICATION'.");
  }

  const openQuestions = readStringArray(rawPayload, "openQuestions", "intentContract", false);
  const intent = validateIntent(rawPayload.intent, status === "READY");

  if (status === "READY" && openQuestions.length > 0) {
    throw new Error("intentContract.openQuestions must be empty when status is READY.");
  }

  if (status === "NEEDS_CLARIFICATION" && openQuestions.length === 0) {
    throw new Error("intentContract.openQuestions must contain at least one question when status is NEEDS_CLARIFICATION.");
  }

  return {
    contractVersion,
    intent,
    openQuestions,
    status,
  };
}

function loadIntentContract(filePath) {
  return validateIntentContract(loadJsonFile(filePath, "Intent contract file"));
}

if (import.meta.main) {
  try {
    const args = parseCliArgs(process.argv.slice(2));
    const inputFile = resolve(args.inputFile);
    const payload = loadIntentContract(inputFile);
    process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`${JSON.stringify({ error: message, ok: false }, null, 2)}\n`);
    process.exitCode = 1;
  }
}

export {
  ALLOWED_PRECISION_MODES,
  ALLOWED_STATUSES,
  DEFAULT_CONTRACT_VERSION,
  isPlainObject,
  loadIntentContract,
  loadJsonFile,
  normalizeConstraints,
  parseCliArgs,
  validateIntent,
  validateIntentContract,
};
