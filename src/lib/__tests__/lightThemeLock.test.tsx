import fs from "fs";
import path from "path";
import React from "react";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import CardNodeRenderer from "@/components/CardNodeRenderer";

describe("Light-only theme enforcement", () => {
  it("RootLayout declares color-scheme light only, supported-color-schemes light, and darkreader-lock", () => {
    const layoutSource = fs.readFileSync(path.resolve("src/app/layout.tsx"), "utf8");
    expect(layoutSource).toContain('<meta name="color-scheme" content="light only" />');
    expect(layoutSource).toContain('<meta name="supported-color-schemes" content="light" />');
    expect(layoutSource).toContain('<meta name="darkreader-lock" />');
    expect(layoutSource).toContain('colorScheme: "only light"');
    expect(layoutSource).toContain('themeColor: "#ffffff"');
  });

  it("globals.css enforces color-scheme: only light and forced-color-adjust: none on card surfaces", () => {
    const css = fs.readFileSync(path.resolve("src/app/globals.css"), "utf8");
    expect(css).toContain("color-scheme: only light;");
    expect(css).toContain(".zenlove-card-light-lock");
    expect(css).toContain("forced-color-adjust: none;");
  });

  it("CardNodeRenderer renders wedding card surfaces locked to light mode", () => {
    const html = renderToStaticMarkup(
      <CardNodeRenderer
        nodes={{
          ROOT: {
            type: { resolvedName: "CanvasRoot" },
            props: { width: 420, height: 800, backgroundColor: "#ffffff" },
          },
          heading: {
            type: { resolvedName: "TextBox" },
            props: { text: "Minh Quân & Bảo Ngọc", top: 80, left: 40, width: 340, height: 48 },
          },
        }}
      />
    );

    expect(html).toContain("zenlove-card-light-lock");
    expect(html).toContain("color-scheme:only light");
    expect(html).toContain("forced-color-adjust:none");
  });
});
