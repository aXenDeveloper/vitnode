import type { z } from "zod";

type NestedParamValue = InputParams[string] | undefined;

export function getDefaults<T extends z.ZodType = z.ZodObject<z.ZodRawShape>>(
  jsonSchema?: z.core.JSONSchema.JSONSchema,
): z.input<T> {
  if (!jsonSchema?.properties) {
    return {} as z.input<T>;
  }

  const defaultValues: Record<string, unknown> = {};

  for (const key in jsonSchema.properties) {
    const prop = jsonSchema.properties[key] as z.core.JSONSchema.JSONSchema;

    if (prop.default !== undefined) {
      defaultValues[key] = prop.default;
      continue;
    }

    if (prop.type === "object" && prop.properties) {
      defaultValues[key] = getDefaults(prop);
      continue;
    }

    defaultValues[key] = undefined;
  }

  return defaultValues as z.input<T>;
}

export interface InputParams {
  [key: string]:
    | InputParams
    | {
        description?: string;
        enum?: string[];
        maxItems?: number;
        maxLength?: number;
        minItems?: number;
        minLength?: number;
        pattern?: string;
        patterns?: string[];
        required?: boolean;
        type?: string;
      };
}

const CONSTRAINTS = [
  "minLength",
  "maxLength",
  "minItems",
  "maxItems",
  "pattern",
] as const;

export function getZodInputParams(
  jsonSchema?: z.core.JSONSchema.JSONSchema,
  parentRequired: string[] = [],
): InputParams {
  if (!jsonSchema?.properties) {
    return {};
  }

  const extractedParams: InputParams = {};
  const requiredFields = new Set(jsonSchema.required ?? parentRequired);

  for (const key in jsonSchema.properties) {
    const prop = jsonSchema.properties[key] as z.core.JSONSchema.JSONSchema;
    const fieldParams: Record<string, unknown> = {};

    if (requiredFields.has(key)) {
      fieldParams.required = true;
    }

    for (const constraint of CONSTRAINTS) {
      if (prop[constraint] !== undefined) {
        fieldParams[constraint] = prop[constraint];
      }
    }
    if (prop.enum) {
      fieldParams.enum = prop.enum;
    }

    // Several patterns on one field, such as the password rules.
    if (prop.allOf) {
      fieldParams.patterns = prop.allOf.map(p => p.pattern).filter(Boolean);
    }

    if (prop.description) {
      fieldParams.description = prop.description;
    }

    switch (prop.type) {
      case "boolean":
        fieldParams.type = "checkbox";
        break;
      case "integer":
      case "number":
        fieldParams.type = "number";
        break;
      case "string":
        if (prop.format === "email") {
          fieldParams.type = "email";
        } else if (key.toLowerCase().includes("password")) {
          fieldParams.type = "password";
        } else {
          fieldParams.type = "text";
        }
        break;
    }

    if (prop.type === "object") {
      extractedParams[key] = getZodInputParams(prop, prop.required);
      continue;
    }

    if (prop.type === "array" && prop.items) {
      const items = prop.items as z.core.JSONSchema.JSONSchema;
      if (items.type === "object") {
        fieldParams.itemParams = getZodInputParams(items, items.required);
      } else {
        fieldParams.itemParams = {
          "": getZodInputParams({ properties: { "": items } }, [])[""],
        };
        if (items.enum) {
          fieldParams.enum = items.enum;
        }
      }
    }
    extractedParams[key] = fieldParams;
  }

  return extractedParams;
}

export function getNestedParam(
  obj: InputParams,
  path: string,
): NestedParamValue {
  return path
    .split(".")
    .reduce<NestedParamValue>(
      (acc, key) =>
        acc && typeof acc === "object" && !Array.isArray(acc) && key in acc
          ? (acc as InputParams)[key]
          : undefined,
      obj,
    );
}

export function isRequiredPath(
  jsonSchema: undefined | z.core.JSONSchema.JSONSchema,
  path: string,
): boolean {
  const [key, ...rest] = path.split(".");
  const property = key ? jsonSchema?.properties?.[key] : undefined;
  if (!key || property === undefined || typeof property === "boolean") {
    return false;
  }
  if (rest.length > 0) return isRequiredPath(property, rest.join("."));

  return jsonSchema?.required?.includes(key) ?? false;
}
