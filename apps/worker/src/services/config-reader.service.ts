import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { parsePreviewConfig } from "@preview-platform/config-schema";
import type { PreviewConfig } from "@preview-platform/config-schema";

export class ConfigReaderService {
  readConfig(repoDir: string): PreviewConfig | null {
    const yamlPath = join(repoDir, "preview.yaml");
    const ymlPath = join(repoDir, "preview.yml");

    let raw: string | null = null;

    if (existsSync(yamlPath)) {
      raw = readFileSync(yamlPath, "utf-8");
    } else if (existsSync(ymlPath)) {
      raw = readFileSync(ymlPath, "utf-8");
    }

    if (!raw) return null;

    // Simple YAML-like parser for MVP (avoids js-yaml dependency)
    const config = this.parseSimpleYaml(raw);

    try {
      return parsePreviewConfig(config);
    } catch {
      return null;
    }
  }

  private parseSimpleYaml(raw: string): Record<string, unknown> {
    // Minimal YAML parser for the specific preview.yaml format
    // This handles the expected structure. For production, use js-yaml.
    const lines = raw.split("\n");
    const result: Record<string, unknown> = {};
    let currentSection: Record<string, unknown> | null = null;
    let sectionKey: string | null = null;
    let versionSet = false;

    for (const line of lines) {
      const trimmed = line.trim();

      if (!trimmed || trimmed.startsWith("#")) continue;

      // Check for version: 1 at root
      if (/^version:\s*\d+$/.test(trimmed) && !versionSet) {
        // Handle inline or at root
        const parts = trimmed.split(":").map((p) => p.trim());
        if (parts[0] === "version" && currentSection === null) {
          result.version = Number.parseInt(parts[1], 10);
          versionSet = true;
        }
        continue;
      }

      // Check for section headers like "build:", "runtime:", "preview:"
      if (/^\w+:$/.test(trimmed) && !trimmed.startsWith(" ")) {
        if (currentSection !== null && sectionKey !== null) {
          result[sectionKey] = currentSection;
        }
        sectionKey = trimmed.replace(":", "").trim();
        currentSection = {};
        continue;
      }

      // Check for key: value pairs
      const match = trimmed.match(/^(\w+):\s*(.*)$/);
      if (match) {
        const [, key, value] = match;
        const parsedValue = this.parseValue(value.trim());

        if (currentSection !== null && sectionKey !== null) {
          currentSection[key] = parsedValue;
        } else {
          result[key] = parsedValue;
        }
      }
    }

    // Save last section
    if (currentSection !== null && sectionKey !== null) {
      result[sectionKey] = currentSection;
    }

    return result;
  }

  private parseValue(value: string): unknown {
    if (value === "true") return true;
    if (value === "false") return false;
    if (value === "null") return null;
    if (/^\d+$/.test(value)) return Number.parseInt(value, 10);
    if (/^\d+\.\d+$/.test(value)) return Number.parseFloat(value);
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      return value.slice(1, -1);
    }
    return value;
  }
}
